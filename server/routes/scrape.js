const express = require('express');
const router = express.Router();
const { ApifyClient } = require('apify-client');
const fetch = require('node-fetch');
const cheerio = require('cheerio');

const client = new ApifyClient({ token: process.env.APIFY_API_TOKEN });

const MIN_IMG_DIMENSION = 100; // px — only skip very small declared sizes
const MAX_IMAGES = 12;         // collect up to 12, studio caps to 6

router.post('/', async (req, res) => {
    try {
        const { url } = req.body;
        if (!url) return res.status(400).json({ error: 'URL is required' });

        let targetUrl = url.trim();
        if (!targetUrl.startsWith('http')) targetUrl = 'https://' + targetUrl;

        console.log(`🔍 Scraping: ${targetUrl}`);

        let companyName = '';
        let phone = '';
        let address = '';
        let description = '';
        let logoUrl = '';
        let images = [];

        // =============================================
        // STEP 1 — Direct fetch + Cheerio (homepage)
        // =============================================
        let $page;
        try {
            const resp = await fetch(targetUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
                },
                timeout: 20000,
                redirect: 'follow'
            });
            const html = await resp.text();
            $page = cheerio.load(html);

            // ---- Company Name ----
            companyName = $page('meta[property="og:site_name"]').attr('content') ||
                $page('title').text().split(/[|\-–—:]/)[0].trim();
            description = $page('meta[name="description"]').attr('content') ||
                $page('meta[property="og:description"]').attr('content') || '';

            // ---- LOGO (best quality) ----
            logoUrl = findBestLogo($page, targetUrl);

            // ---- HIGH-RES IMAGES ----
            images = extractHighResImages($page, targetUrl);

            // ---- Phone ----
            $page('a[href^="tel:"]').each((i, el) => {
                if (!phone) {
                    const raw = $page(el).attr('href').replace('tel:', '').trim();
                    if (raw.replace(/\D/g, '').length >= 10) phone = raw;
                }
            });
            if (!phone) {
                const bodyText = $page('body').text();
                const phoneMatch = bodyText.match(/(\+?\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4})/);
                if (phoneMatch && phoneMatch[0].replace(/\D/g, '').length >= 10) phone = phoneMatch[0].trim();
            }

            // ---- Address (structured data) ----
            $page('script[type="application/ld+json"]').each((i, el) => {
                try {
                    const data = JSON.parse($page(el).html());
                    walkStructuredData(data);
                    function walkStructuredData(obj) {
                        if (!obj || typeof obj !== 'object') return;
                        if (obj.address) {
                            if (typeof obj.address === 'string') { if (!address) address = obj.address; }
                            else if (obj.address.streetAddress) {
                                address = [obj.address.streetAddress, obj.address.addressLocality,
                                obj.address.addressRegion].filter(Boolean).join(', ');
                            }
                        }
                        if (obj.telephone && !phone) phone = obj.telephone;
                        if (obj.logo && !logoUrl) logoUrl = resolveUrl(typeof obj.logo === 'string' ? obj.logo : obj.logo.url, targetUrl);
                        if (Array.isArray(obj['@graph'])) obj['@graph'].forEach(walkStructuredData);
                    }
                } catch (e) { }
            });

            // Address from HTML
            if (!address) {
                const addrSels = ['.address', '[class*="address"]', '[itemprop="address"]', 'address'];
                for (const sel of addrSels) {
                    const el = $page(sel).first();
                    if (el.length) { address = el.text().trim().replace(/\s+/g, ' ').substring(0, 200); break; }
                }
            }

        } catch (e) {
            console.log('⚠️ Direct fetch failed:', e.message);
        }

        // =============================================
        // STEP 2 — Scrape sub-pages for more images
        // =============================================
        if (images.length < 6 && $page) {
            try {
                const subPages = findImagePages($page, targetUrl);
                console.log(`📄 Scraping ${subPages.length} sub-pages for more images...`);

                const subPromises = subPages.slice(0, 4).map(async (pageUrl) => {
                    try {
                        const resp = await fetch(pageUrl, {
                            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
                            timeout: 10000, redirect: 'follow'
                        });
                        const html = await resp.text();
                        const $sub = cheerio.load(html);
                        return extractHighResImages($sub, pageUrl);
                    } catch (e) { return []; }
                });

                const subResults = await Promise.all(subPromises);
                for (const subImages of subResults) {
                    images.push(...subImages);
                }
            } catch (e) {
                console.log('Sub-page scraping error:', e.message);
            }
        }

        // =============================================
        // STEP 3 — Apify fallback for tough sites
        // =============================================
        if (images.length < 3) {
            try {
                console.log('📡 Using Apify crawler as fallback...');
                const crawlerRun = await client.actor('apify/website-content-crawler').call({
                    startUrls: [{ url: targetUrl }],
                    maxCrawlPages: 5,
                    maxCrawlDepth: 1,
                }, { waitForFinish: 120 });

                const { items } = await client.dataset(crawlerRun.defaultDatasetId).listItems();
                for (const page of items) {
                    if (!companyName && page.metadata?.title) {
                        companyName = page.metadata.title.split(/[|\-–—:]/)[0].trim();
                    }
                    if (!description && page.metadata?.description) {
                        description = page.metadata.description;
                    }
                }
            } catch (e) {
                console.log('Apify crawler error:', e.message);
            }
        }

        // =============================================
        // STEP 4 — Verify image sizes server-side
        // =============================================
        images = [...new Set(images)].filter(img => img && img.startsWith('http'));

        if (images.length > 0) {
            console.log(`🔎 Verifying ${images.length} candidate images...`);
            images = await filterByActualSize(images);
            console.log(`📸 ${images.length} images passed verification`);
        }

        images = images.slice(0, MAX_IMAGES);

        // ---- Fallback company name ----
        if (!companyName) {
            try {
                companyName = new URL(targetUrl).hostname.replace('www.', '').split('.')[0];
                companyName = companyName.charAt(0).toUpperCase() + companyName.slice(1);
            } catch (e) { companyName = 'Company'; }
        }

        const result = {
            companyName,
            logo: logoUrl,
            phone: phone || '',
            address: address || '',
            website: targetUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''),
            description: description || '',
            images
        };

        console.log(`✅ Scraping complete: ${result.companyName}, ${result.images.length} high-res images, logo: ${logoUrl ? 'YES' : 'NO'}`);
        res.json(result);

    } catch (error) {
        console.error('Scraping error:', error);
        res.status(500).json({ error: 'Failed to scrape: ' + error.message });
    }
});

// ===================================================
// LOGO DETECTION — find best quality logo
// ===================================================
function findBestLogo($, baseUrl) {
    const candidates = [];

    // 1. SVG logos (best quality - vector)
    $('img[class*="logo"], img[id*="logo"], .logo img, #logo img, [class*="brand"] img, img[alt*="logo" i], img[src*="logo"], a[class*="logo"] img, header a:first-of-type img').each((i, el) => {
        const src = getBestImageSrc($(el), baseUrl);
        if (src) {
            const isSvg = src.toLowerCase().includes('.svg');
            candidates.push({ src, priority: isSvg ? 100 : 50, type: 'img-selector' });
        }
    });

    // 2. SVG inline logo
    $('a[class*="logo"] svg, .logo svg, header a svg').each((i, el) => {
        // Can't use inline SVG as image URL, skip
    });

    // 3. OG image as logo fallback (usually high-res)
    const ogLogo = $('meta[property="og:logo"]').attr('content') ||
        $('link[rel="icon"][sizes="192x192"]').attr('href') ||
        $('link[rel="apple-touch-icon"]').attr('href') ||
        $('link[rel="apple-touch-icon-precomposed"]').attr('href');
    if (ogLogo) {
        candidates.push({ src: resolveUrl(ogLogo, baseUrl), priority: 40, type: 'meta-icon' });
    }

    // 4. Large favicon/manifest icon
    $('link[rel="icon"]').each((i, el) => {
        const sizes = $(el).attr('sizes') || '';
        const size = parseInt(sizes.split('x')[0]) || 0;
        const href = $(el).attr('href');
        if (href && size >= 128) {
            candidates.push({ src: resolveUrl(href, baseUrl), priority: 30 + size / 10, type: 'favicon' });
        }
    });

    // Sort by priority (highest first) and return the best
    candidates.sort((a, b) => b.priority - a.priority);

    for (const c of candidates) {
        if (c.src && !c.src.includes('data:')) {
            console.log(`🏷️ Logo found (${c.type}): ${c.src}`);
            return c.src;
        }
    }
    return '';
}

// ===================================================
// HIGH-RES IMAGE EXTRACTION
// ===================================================
function extractHighResImages($, baseUrl) {
    const images = [];
    const seen = new Set();

    // 1. OG image (usually hero banner, high-res)
    const ogImage = $('meta[property="og:image"]').attr('content');
    if (ogImage) {
        const resolved = resolveUrl(ogImage, baseUrl);
        if (resolved && !seen.has(resolved)) {
            seen.add(resolved);
            images.push(resolved);
        }
    }

    // 2. Hero / banner / slider images (these are almost always high-res)
    const heroPriority = [
        '.hero img', '.banner img', '.slider img', '.swiper img',
        '.carousel img', '.slideshow img', '[class*="hero"] img',
        '[class*="banner"] img', '[class*="slider"] img', '[class*="slide"] img',
        '[class*="carousel"] img', '.featured img', '[class*="featured"] img',
        'main > section:first-of-type img', '.home-banner img'
    ];
    for (const sel of heroPriority) {
        $(sel).each((i, el) => {
            const src = getBestImageSrc($(el), baseUrl);
            if (src && !seen.has(src) && !isJunk(src)) {
                seen.add(src);
                images.push(src);
            }
        });
    }

    // 3. All <img> tags — get highest-res version via srcset
    $('img').each((i, el) => {
        const src = getBestImageSrc($(el), baseUrl);
        if (!src || seen.has(src) || isJunk(src)) return;

        // Check declared dimensions
        const w = parseInt($(el).attr('width')) || 0;
        const h = parseInt($(el).attr('height')) || 0;

        // Skip images with BOTH width AND height declared as tiny
        if (w > 0 && h > 0 && w < MIN_IMG_DIMENSION && h < MIN_IMG_DIMENSION) return;

        // Skip logo-like images (already handled above)
        const alt = ($(el).attr('alt') || '').toLowerCase();
        const cls = ($(el).attr('class') || '').toLowerCase();
        if (cls.includes('logo') || alt.includes('logo') || cls.includes('icon')) return;

        seen.add(src);
        images.push(src);
    });

    // 4. CSS background images (for hero sections)
    $('[style*="background-image"]').each((i, el) => {
        const style = $(el).attr('style') || '';
        const match = style.match(/background-image\s*:\s*url\(["']?([^"')]+)["']?\)/i);
        if (match) {
            const src = resolveUrl(match[1], baseUrl);
            if (src && !seen.has(src) && !isJunk(src)) {
                seen.add(src);
                images.push(src);
            }
        }
    });

    // 5. <picture> / <source> elements (responsive high-res)
    $('picture source').each((i, el) => {
        const srcset = $(el).attr('srcset') || '';
        const best = pickBestFromSrcset(srcset, baseUrl);
        if (best && !seen.has(best) && !isJunk(best)) {
            seen.add(best);
            images.push(best);
        }
    });

    return images;
}

// ===================================================
// Get the BEST (highest-res) image src
// ===================================================
function getBestImageSrc($el, baseUrl) {
    // 1. srcset — pick the widest
    const srcset = $el.attr('srcset') || '';
    if (srcset) {
        const best = pickBestFromSrcset(srcset, baseUrl);
        if (best) return best;
    }

    // 2. data-src variants (lazy-loaded, often full-res)
    const dataSources = [
        'data-src', 'data-lazy-src', 'data-original', 'data-hi-res-src',
        'data-large_image', 'data-full-src', 'data-zoom-image',
        'data-srcset', 'data-image', 'data-bg'
    ];
    for (const attr of dataSources) {
        const val = $el.attr(attr);
        if (val && !val.startsWith('data:')) {
            if (attr === 'data-srcset') {
                const best = pickBestFromSrcset(val, baseUrl);
                if (best) return best;
            } else {
                return resolveUrl(val, baseUrl);
            }
        }
    }

    // 3. Regular src
    const src = $el.attr('src') || '';
    if (src && !src.startsWith('data:')) {
        return resolveUrl(src, baseUrl);
    }

    return '';
}

// ===================================================
// Parse srcset and pick the widest image
// ===================================================
function pickBestFromSrcset(srcset, baseUrl) {
    if (!srcset) return '';
    const entries = srcset.split(',').map(s => s.trim()).filter(Boolean);
    let bestUrl = '';
    let bestWidth = 0;

    for (const entry of entries) {
        const parts = entry.split(/\s+/);
        const url = parts[0];
        const descriptor = parts[1] || '';
        let width = 0;

        if (descriptor.endsWith('w')) {
            width = parseInt(descriptor) || 0;
        } else if (descriptor.endsWith('x')) {
            width = (parseFloat(descriptor) || 1) * 1000; // treat 2x as ~2000w
        }

        if (url && width > bestWidth) {
            bestWidth = width;
            bestUrl = url;
        }
    }

    // If no width descriptor, take the last one (usually largest)
    if (!bestUrl && entries.length) {
        bestUrl = entries[entries.length - 1].split(/\s+/)[0];
    }

    return bestUrl ? resolveUrl(bestUrl, baseUrl) : '';
}

// ===================================================
// Find sub-pages likely to have good images
// ===================================================
function findImagePages($, baseUrl) {
    const links = new Set();
    const baseHost = new URL(baseUrl).hostname;

    $('a[href]').each((i, el) => {
        const href = $(el).attr('href') || '';
        const text = ($(el).text() || '').toLowerCase();
        const resolved = resolveUrl(href, baseUrl);

        if (!resolved) return;
        try {
            const linkHost = new URL(resolved).hostname;
            if (linkHost !== baseHost) return; // same domain only
        } catch (e) { return; }

        // Look for pages likely to have product/gallery images
        const lower = resolved.toLowerCase();
        if (lower.includes('/product') || lower.includes('/gallery') ||
            lower.includes('/collection') || lower.includes('/shop') ||
            lower.includes('/portfolio') || lower.includes('/photo') ||
            lower.includes('/image') || lower.includes('/media') ||
            text.includes('product') || text.includes('gallery') ||
            text.includes('collection') || text.includes('shop') ||
            text.includes('best seller') || text.includes('featured')) {
            links.add(resolved);
        }
    });

    return [...links];
}

// ===================================================
// Verify image dimensions by fetching headers
// ===================================================
async function filterByActualSize(urls) {
    const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB max — larger images time out via proxy

    const checks = urls.map(async (url) => {
        try {
            const resp = await fetch(url, {
                method: 'HEAD',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                    'Accept': 'image/*,*/*'
                },
                timeout: 5000, redirect: 'follow'
            });

            // If HEAD fails (403, 405, etc.), still keep the image — many CDNs block HEAD
            if (!resp.ok) {
                console.log(`  📸 KEEP (HEAD ${resp.status}): ${url.substring(0, 80)}...`);
                return { url, size: 50000 };
            }

            const contentType = resp.headers.get('content-type') || '';
            const size = parseInt(resp.headers.get('content-length') || '0');

            // Skip confirmed tiny images (< 5KB)
            if (size > 0 && size < 5000 && contentType.includes('image')) {
                console.log(`  ❌ SKIP (${size}B too small): ${url.substring(0, 80)}...`);
                return null;
            }

            // Skip excessively large images (> 10MB) — will time out via proxy
            if (size > MAX_FILE_SIZE) {
                console.log(`  ❌ SKIP (${(size / 1024 / 1024).toFixed(1)}MB too large): ${url.substring(0, 80)}...`);
                return null;
            }

            console.log(`  ✅ KEEP (${size > 0 ? (size / 1024).toFixed(0) + 'KB' : 'unknown size'}): ${url.substring(0, 80)}...`);
            return { url, size: size || 50000 };
        } catch (e) {
            // Network error — still keep the image
            console.log(`  📸 KEEP (error, including anyway): ${url.substring(0, 80)}...`);
            return { url, size: 50000 };
        }
    });

    const results = await Promise.all(checks);

    // Sort: prefer images in the 50KB-5MB sweet spot (good quality, fast loading)
    return results
        .filter(Boolean)
        .sort((a, b) => {
            // Prioritize images in 50KB-5MB range
            const SWEET_LOW = 50000;
            const SWEET_HIGH = 5 * 1024 * 1024;
            const aInSweet = a.size >= SWEET_LOW && a.size <= SWEET_HIGH;
            const bInSweet = b.size >= SWEET_LOW && b.size <= SWEET_HIGH;
            if (aInSweet && !bInSweet) return -1;
            if (!aInSweet && bInSweet) return 1;
            return b.size - a.size; // Within same category, bigger = better
        })
        .map(r => r.url);
}

// ===================================================
// Utility functions
// ===================================================
function resolveUrl(src, base) {
    try {
        if (!src) return '';
        // Strip leading/trailing whitespace
        src = src.trim();

        // Detect embedded full URL inside a path:
        // e.g. /quality=80/https://crumbl.video/img.png
        // or /_next/image?url=https://cdn.com/img.png&w=1920
        const embeddedMatch = src.match(/(?:^\/[^/]*\/)(https?:\/\/.+)/);
        if (embeddedMatch) {
            return embeddedMatch[1];
        }
        // Also check for ?url= parameter pattern (Next.js image optimization)
        const urlParamMatch = src.match(/[?&]url=(https?(?:%3A|:)\/\/.+?)(?:&|$)/i);
        if (urlParamMatch) {
            return decodeURIComponent(urlParamMatch[1]);
        }

        if (src.startsWith('//')) return 'https:' + src;
        if (src.startsWith('http')) return src;

        const resolved = new URL(src, base).href;

        // Final safety check: if the resolved URL has an embedded http(s):// in the path, extract it
        const pathEmbedded = resolved.match(/https?:\/\/[^/]+\/.*?(https?:\/\/.+)/);
        if (pathEmbedded) {
            return pathEmbedded[1];
        }

        return resolved;
    } catch (e) { return ''; }
}

function isJunk(src) {
    const lower = src.toLowerCase();
    return lower.includes('favicon') || lower.includes('pixel') ||
        lower.includes('tracking') || lower.includes('1x1') ||
        lower.includes('spacer') || lower.includes('spinner') ||
        lower.includes('emoji') || lower.includes('badge') ||
        lower.includes('blank.gif') || lower.includes('placeholder') ||
        lower.includes('loading') || lower.includes('payment') ||
        lower.includes('visa') || lower.includes('mastercard') ||
        lower.includes('paypal') || lower.includes('sprite') ||
        lower.endsWith('.ico') ||
        lower.includes('rating') || lower.includes('star') ||
        lower.includes('social') || lower.includes('facebook') ||
        lower.includes('twitter') || lower.includes('instagram') ||
        lower.includes('youtube') || lower.includes('tiktok') ||
        lower.includes('whatsapp');
}

module.exports = router;
