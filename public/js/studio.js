// ============================================
// Vibe Studio — Editor Logic
// Smooth transitions, end screen, zoom
// ============================================

// ---- State ----
let projectData = null;
let currentPanel = 'slideshow';
let currentImageIndex = 0;
let replacingImageIndex = -1;
let isPlaying = false;
let playTimer = null;
let accentColor = '#6367cd';
let qrCodeDataUrl = '';
let preloadedQrImage = null;

let selectedMusic = 'none';
let preloadedImages = {};
let transitionProgress = 0;
let isTransitioning = false;
let animFrameId = null;
let showingEndScreen = false;

const MAX_SLIDES = 6;          // exactly 6 image slides
const SLIDE_DURATION = 4000;   // 4s per slide → 24s total
const END_SCREEN_DURATION = 6000; // 6s end screen → 30s total
const TRANSITION_DURATION = 1000; // 1s crossfade
const ZOOM_AMOUNT = 0.15;      // Ken Burns zoom range

// ---- DOM ----
const $ = (id) => document.getElementById(id);

// ---- Proxy helper ----
function proxyUrl(url) {
    if (!url) return '';
    if (url.startsWith('data:') || url.startsWith('/') || url.startsWith('blob:')) return url;
    return '/api/image-proxy?url=' + encodeURIComponent(url);
}

// ---- Init ----
document.addEventListener('DOMContentLoaded', () => {
    const stored = sessionStorage.getItem('vibeStudioData');
    if (!stored) { window.location.href = '/'; return; }

    projectData = JSON.parse(stored);
    // Cap images to 6 slides for a 30-second ad
    if (projectData.images && projectData.images.length > MAX_SLIDES) {
        projectData.images = projectData.images.slice(0, MAX_SLIDES);
    }
    console.log('📦 Project data loaded:', projectData.images?.length, 'slides');

    initPanels();
    preloadAllImages().then(() => {
        renderSlideshow();
        populateFields();
        drawCurrentFrame();
        renderTimeline();
        generateQrCode();
    });
    setupEventListeners();
});

// ---- Preload all images via proxy ----
async function preloadAllImages() {
    const promises = (projectData.images || []).map((src, i) => {
        return new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => { preloadedImages[i] = img; resolve(); };
            img.onerror = () => { preloadedImages[i] = null; resolve(); };
            img.src = proxyUrl(src);
        });
    });

    // Preload logo
    if (projectData.logo) {
        promises.push(new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => { preloadedImages['logo'] = img; resolve(); };
            img.onerror = () => { preloadedImages['logo'] = null; resolve(); };
            img.src = proxyUrl(projectData.logo);
        }));
    }

    await Promise.all(promises);
    console.log(`✅ Preloaded ${Object.keys(preloadedImages).length} images`);
}

// ---- Panel Navigation ----
function initPanels() {
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', () => switchPanel(item.dataset.panel));
    });
}

function switchPanel(panel) {
    currentPanel = panel;
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.querySelector(`[data-panel="${panel}"]`).classList.add('active');
    document.querySelectorAll('.panel-view').forEach(p => p.style.display = 'none');
    const map = { slideshow: 'panelSlideshow', banner: 'panelBanner', endscreen: 'panelEndscreen', qrcode: 'panelQrcode', music: 'panelMusic', voice: 'panelVoice' };
    $(map[panel]).style.display = '';

    if (panel === 'endscreen') {
        showingEndScreen = true;
        drawCurrentFrame();
    } else {
        showingEndScreen = false;
        drawCurrentFrame();
    }
}

// ---- Populate Fields ----
function populateFields() {
    const d = projectData;
    $('bannerCompanyName').value = d.companyName || '';
    $('bannerAddress').value = d.address || '';
    $('bannerPhone').value = d.phone || '';
    $('bannerWebsite').value = d.website || '';
    if (!d.address) $('addressMissing').style.display = '';

    if (d.logo) {
        $('bannerLogoImg').src = proxyUrl(d.logo);
        $('endLogoImg').src = proxyUrl(d.logo);
        $('bannerLogoText').textContent = 'Logo found online';
        $('endLogoText').textContent = 'Logo found online';
    } else {
        $('bannerLogoText').textContent = 'No logo found';
        $('endLogoText').textContent = 'No logo found';
    }

    $('endCompanyName').value = d.companyName || '';
    $('endAddress').value = d.address || '';
    $('endPhone').value = d.phone || '';
    $('endWebsite').value = d.website || '';
    $('qrUrl').value = d.website || '';


}

// ---- Slideshow Panel ----
function renderSlideshow() {
    const list = $('imageList');
    list.innerHTML = '';
    const images = projectData.images || [];
    if (!images.length) {
        list.innerHTML = '<p style="color:var(--text-muted);padding:20px;text-align:center">No images found.</p>';
        return;
    }

    images.forEach((src, i) => {
        const start = i * (SLIDE_DURATION / 1000);
        const end = (i + 1) * (SLIDE_DURATION / 1000);
        const item = document.createElement('div');
        item.className = 'image-item' + (i === currentImageIndex ? ' active' : '');
        item.innerHTML = `
      <div class="image-thumb">
        <img src="${proxyUrl(src)}" alt="Image ${i + 1}" onerror="this.style.display='none'">
        <div class="image-change-btn" data-index="${i}">Change</div>
      </div>
      <div class="image-info">
        <div class="image-info-title">Image #${i + 1}</div>
        <div class="image-info-time">from ${start} to ${end} seconds</div>
        ${i === currentImageIndex ? '<div class="image-info-status">Currently visible</div>' : ''}
      </div>
      <div class="image-item-actions">
        <button title="More" data-index="${i}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
        </button>
      </div>`;
        item.addEventListener('click', (e) => {
            if (!e.target.closest('.image-change-btn') && !e.target.closest('.image-item-actions')) {
                currentImageIndex = i;
                showingEndScreen = false;
                renderSlideshow();
                drawCurrentFrame();
                renderTimeline();
            }
        });
        list.appendChild(item);
    });

    list.querySelectorAll('.image-change-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            openImageModal(parseInt(btn.dataset.index));
        });
    });
}

// ---- Image Modal ----
function openImageModal(index) {
    replacingImageIndex = index;
    $('modalTitle').textContent = `Replace Image #${index + 1}`;
    const grid = $('imageGrid');
    grid.innerHTML = '';

    const uploadItem = document.createElement('div');
    uploadItem.className = 'upload-area';
    uploadItem.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg><span class="btn btn-secondary btn-sm">Upload</span>`;
    uploadItem.addEventListener('click', () => $('imageUploadInput').click());
    grid.appendChild(uploadItem);

    (projectData.images || []).forEach((src, i) => {
        const item = document.createElement('div');
        item.className = 'image-grid-item' + (i === index ? ' selected' : '');
        item.innerHTML = `<img src="${proxyUrl(src)}" alt="Option ${i + 1}" onerror="this.parentElement.style.display='none'">`;
        item.addEventListener('click', () => {
            projectData.images[replacingImageIndex] = src;
            sessionStorage.setItem('vibeStudioData', JSON.stringify(projectData));
            // Re-preload that image
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => { preloadedImages[replacingImageIndex] = img; drawCurrentFrame(); };
            img.src = proxyUrl(src);
            closeImageModal();
            renderSlideshow();
            renderTimeline();
        });
        grid.appendChild(item);
    });

    $('imageModal').classList.add('active');
}

function closeImageModal() {
    $('imageModal').classList.remove('active');
    replacingImageIndex = -1;
}

// ============================================
// CANVAS RENDERING — with transitions
// ============================================
function drawCurrentFrame() {
    const canvas = $('previewCanvas');
    const ctx = canvas.getContext('2d');
    canvas.width = 1280;
    canvas.height = 720;

    if (showingEndScreen) {
        drawEndScreen(ctx, 1280, 720);
    } else {
        // Static preview shows mid-zoom
        drawSlide(ctx, 1280, 720, currentImageIndex, 1.0, 0.5);
        drawBottomBanner(ctx, 1280, 720);
    }
}

// zoomProgress: 0→1 over the slide duration (Ken Burns)
function drawSlide(ctx, w, h, index, alpha, zoomProgress) {
    ctx.save();
    ctx.globalAlpha = alpha;

    const img = preloadedImages[index];
    if (img) {
        // Ken Burns: even slides zoom IN (1→1+Z), odd zoom OUT (1+Z→1)
        const zp = typeof zoomProgress === 'number' ? zoomProgress : 0.5;
        const zoomIn = (index % 2 === 0);
        const zoom = zoomIn
            ? 1.0 + ZOOM_AMOUNT * zp
            : 1.0 + ZOOM_AMOUNT * (1.0 - zp);

        // Cover-fit with zoom
        const baseScale = Math.max(w / img.width, h / img.height);
        const scale = baseScale * zoom;
        const iw = img.width * scale;
        const ih = img.height * scale;
        ctx.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
    } else {
        ctx.fillStyle = '#12132a';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#6a6a8a';
        ctx.font = '20px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Image could not be loaded', w / 2, h / 2);
    }
    ctx.restore();
}

function drawBottomBanner(ctx, w, h) {
    const name = $('bannerCompanyName')?.value || projectData.companyName || '';
    const phone = $('bannerPhone')?.value || projectData.phone || '';
    const website = $('bannerWebsite')?.value || projectData.website || '';
    const address = $('bannerAddress')?.value || projectData.address || '';
    const logoImg = preloadedImages['logo'];
    const bannerH = 110;

    // ── QR Code — top-right corner of video ──
    if (preloadedQrImage) {
        const qrSize = 100;
        // Rounded white background
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        roundRect(ctx, w - qrSize - 18, 12, qrSize + 12, qrSize + 12, 10);
        ctx.fill();
        ctx.restore();
        ctx.drawImage(preloadedQrImage, w - qrSize - 12, 18, qrSize, qrSize);
    }

    // ── Bottom banner bar ──
    // Gradient overlay for readability
    const grad = ctx.createLinearGradient(0, h - bannerH - 30, 0, h);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.3, 'rgba(0,0,0,0.6)');
    grad.addColorStop(1, 'rgba(0,0,0,0.88)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, h - bannerH - 30, w, bannerH + 30);

    // Accent top line
    ctx.fillStyle = accentColor;
    ctx.fillRect(0, h - bannerH, w, 3);

    const padX = 24;
    const logoSize = 70;
    let textLeft = padX;

    // ── Logo (rounded square) ──
    if (logoImg) {
        const logoX = padX;
        const logoY = h - bannerH + 18;
        // White rounded background
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        roundRect(ctx, logoX - 4, logoY - 4, logoSize + 8, logoSize + 8, 12);
        ctx.fill();
        // Clip to rounded rect
        ctx.beginPath();
        roundRect(ctx, logoX, logoY, logoSize, logoSize, 10);
        ctx.clip();
        
        // Calculate aspect ratio to fit logo properly
        const imgAspect = logoImg.width / logoImg.height;
        let drawWidth = logoSize;
        let drawHeight = logoSize;
        
        if (imgAspect > 1) {
            // Wide logo - fit width
            drawHeight = logoSize / imgAspect;
        } else {
            // Tall logo - fit height
            drawWidth = logoSize * imgAspect;
        }
        
        // Center the logo in the container
        const drawX = logoX + (logoSize - drawWidth) / 2;
        const drawY = logoY + (logoSize - drawHeight) / 2;
        
        ctx.drawImage(logoImg, drawX, drawY, drawWidth, drawHeight);
        ctx.restore();
        textLeft = padX + logoSize + 18;
    }

    // ── Company Name ──
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const nameY = h - bannerH + 18;
    ctx.fillText(name, textLeft, nameY);

    // ── Address with pin icon ──
    let detailY = nameY + 30;
    if (address) {
        ctx.fillStyle = '#e74c6f';
        ctx.font = '14px Inter, sans-serif';
        ctx.fillText('📍', textLeft, detailY);
        ctx.fillStyle = '#ccc';
        ctx.fillText(address, textLeft + 20, detailY);
        detailY += 22;
    }

    // ── Website with link icon ──
    if (website) {
        ctx.fillStyle = '#888';
        ctx.font = '14px Inter, sans-serif';
        ctx.fillText('🔗', textLeft, detailY);
        ctx.fillStyle = '#aaa';
        ctx.fillText(website.replace(/^https?:\/\//, ''), textLeft + 20, detailY);
    }

    // ── Phone Number (large, right side) ──
    if (phone) {
        ctx.font = 'bold 32px Inter, sans-serif';
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(phone, w - 28, h - bannerH / 2 + 4);
    }

    ctx.textBaseline = 'alphabetic';
}

// Helper: draw a rounded rectangle path
function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

// ---- End Screen (matching Vibe.co exactly) ----
function drawEndScreen(ctx, w, h) {
    const name = $('endCompanyName')?.value || projectData.companyName || '';
    const phone = $('endPhone')?.value || projectData.phone || '';
    const address = $('endAddress')?.value || projectData.address || '';
    const website = $('endWebsite')?.value || projectData.website || '';
    const logoImg = preloadedImages['logo'];

    // White background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // === QR Code == top-right
    if (qrCodeDataUrl) {
        const qrImg = new Image();
        qrImg.onload = () => { ctx.drawImage(qrImg, w - 190, 30, 160, 160); };
        qrImg.src = qrCodeDataUrl;
    }

    // === Logo === centered top
    let logoBottom = 200;
    if (logoImg) {
        const maxLogoW = 180;
        const ratio = logoImg.height / logoImg.width;
        const lw = Math.min(logoImg.width, maxLogoW);
        const lh = lw * ratio;
        ctx.drawImage(logoImg, (w - lw) / 2, 120, lw, lh);
        logoBottom = 120 + lh + 30;
    }

    // === Phone === large, accent color
    ctx.fillStyle = accentColor;
    ctx.font = 'bold 64px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const phoneY = logoBottom + 30;
    ctx.fillText(phone || '', w / 2, phoneY);

    // === Company Name ===
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 38px Inter, sans-serif';
    const nameY = phoneY + 70;
    ctx.fillText(name, w / 2, nameY);

    // === Address with pin ===
    const detailY = nameY + 60;
    if (address) {
        ctx.fillStyle = '#555';
        ctx.font = '20px Inter, sans-serif';
        // Red pin dot
        ctx.fillStyle = '#e74c6f';
        ctx.beginPath();
        ctx.arc(w / 2 - ctx.measureText(address).width / 2 - 20, detailY, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#333';
        ctx.fillText(address, w / 2, detailY);
    }

    // === Website with link icon ===
    const webY = detailY + 40;
    if (website) {
        ctx.fillStyle = '#555';
        ctx.font = '20px Inter, sans-serif';
        // Link icon (chain)
        ctx.fillStyle = '#888';
        const linkText = '🔗 ' + website.replace(/^https?:\/\//, '');
        ctx.fillText(linkText, w / 2, webY);
    }

    ctx.textBaseline = 'alphabetic';
}

// ============================================
// TRANSITION PLAYBACK ENGINE
// ============================================
function startPlayback() {
    if (isPlaying) return;
    isPlaying = true;
    showingEndScreen = false;
    updatePlayIcons(true);

    const images = projectData.images || [];
    if (!images.length) return;

    // Play voice audio if available
    const voiceAudioUrl = projectData.voiceAudioUrl;
    if (voiceAudioUrl) {
        const voiceAudio = new Audio(voiceAudioUrl);
        voiceAudio.id = 'voiceAudio';
        voiceAudio.play().catch(() => {});
    }



    let slideStart = performance.now();
    let fromIndex = currentImageIndex;
    let toIndex = (fromIndex + 1) % (images.length + 1); // +1 for end screen

    function animate(now) {
        if (!isPlaying) return;

        const elapsed = now - slideStart;
        const canvas = $('previewCanvas');
        const ctx = canvas.getContext('2d');
        canvas.width = 1280;
        canvas.height = 720;
        const W = 1280, H = 720;

        // Zoom progress for the whole slide (0→1)
        const zoomP = Math.min(elapsed / SLIDE_DURATION, 1.0);

        if (elapsed < SLIDE_DURATION - TRANSITION_DURATION) {
            // Show current slide fully with Ken Burns zoom
            if (fromIndex >= images.length) {
                drawEndScreen(ctx, W, H);
            } else {
                ctx.fillStyle = '#000';
                ctx.fillRect(0, 0, W, H);
                drawSlide(ctx, W, H, fromIndex, 1.0, zoomP);
                drawBottomBanner(ctx, W, H);
            }
        } else if (elapsed < SLIDE_DURATION) {
            // Crossfade transition (zoom continues)
            const t = (elapsed - (SLIDE_DURATION - TRANSITION_DURATION)) / TRANSITION_DURATION;
            const easedT = t * t * (3 - 2 * t); // smoothstep
            const nextZoomP = t * (TRANSITION_DURATION / SLIDE_DURATION); // early zoom for incoming

            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, W, H);

            if (fromIndex >= images.length) {
                drawEndScreen(ctx, W, H);
            } else {
                drawSlide(ctx, W, H, fromIndex, 1.0 - easedT, zoomP);
            }

            if (toIndex >= images.length) {
                ctx.save();
                ctx.globalAlpha = easedT;
                drawEndScreen(ctx, W, H);
                ctx.restore();
            } else {
                drawSlide(ctx, W, H, toIndex, easedT, nextZoomP);
                drawBottomBanner(ctx, W, H);
            }
        } else {
            // Advance to next slide
            fromIndex = toIndex;
            currentImageIndex = fromIndex < images.length ? fromIndex : 0;

            if (fromIndex >= images.length) {
                // End screen shown, stop after a delay
                drawEndScreen(ctx, W, H);
                showingEndScreen = true;
                setTimeout(() => stopPlayback(), END_SCREEN_DURATION);
                renderSlideshow();
                renderTimeline();
                return;
            }

            toIndex = (fromIndex + 1) % (images.length + 1);
            slideStart = now;
            renderSlideshow();
            renderTimeline();
        }

        // Update timeline time
        const totalDuration = (images.length + 1) * (SLIDE_DURATION / 1000);
        const currentTime = fromIndex * (SLIDE_DURATION / 1000) + (elapsed / 1000);
        $('timelineTime').textContent = formatTime(currentTime) + ' / ' + formatTime(totalDuration);

        animFrameId = requestAnimationFrame(animate);
    }

    animFrameId = requestAnimationFrame(animate);
}

function stopPlayback() {
    isPlaying = false;
    if (animFrameId) cancelAnimationFrame(animFrameId);
    animFrameId = null;
    updatePlayIcons(false);

    // Pause voice
    const voiceAudio = $('voiceAudio');
    if (voiceAudio) voiceAudio.pause();

    drawCurrentFrame();
}

function togglePlay() {
    if (isPlaying) stopPlayback();
    else startPlayback();
}

function updatePlayIcons(playing) {
    const icon = playing
        ? '<svg viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16" fill="currentColor"/><rect x="14" y="4" width="4" height="16" fill="currentColor"/></svg>'
        : '<svg viewBox="0 0 24 24"><polygon points="5,3 19,12 5,21" fill="currentColor"/></svg>';
    $('previewPlayBtn').innerHTML = icon;
    $('timelinePlayBtn').innerHTML = icon;
}

// ---- Timeline ----
function renderTimeline() {
    const container = $('timelineThumbs');
    container.innerHTML = '';
    const images = projectData.images || [];

    images.forEach((src, i) => {
        const thumb = document.createElement('div');
        thumb.className = 'timeline-thumb' + (i === currentImageIndex && !showingEndScreen ? ' active' : '');
        thumb.innerHTML = `<img src="${proxyUrl(src)}" alt="T${i + 1}" onerror="this.style.display='none'">`;
        thumb.addEventListener('click', () => {
            currentImageIndex = i;
            showingEndScreen = false;
            if (isPlaying) stopPlayback();
            renderSlideshow();
            drawCurrentFrame();
            renderTimeline();
        });
        container.appendChild(thumb);
    });

    // End screen thumb
    const endThumb = document.createElement('div');
    endThumb.className = 'timeline-thumb' + (showingEndScreen ? ' active' : '');
    endThumb.style.background = '#fff';
    endThumb.style.display = 'flex';
    endThumb.style.alignItems = 'center';
    endThumb.style.justifyContent = 'center';
    endThumb.style.fontSize = '8px';
    endThumb.style.color = '#333';
    endThumb.style.fontWeight = '700';
    endThumb.innerHTML = '<span style="font-size:7px;line-height:1.1;text-align:center">END<br>SCREEN</span>';
    endThumb.addEventListener('click', () => {
        showingEndScreen = true;
        if (isPlaying) stopPlayback();
        drawCurrentFrame();
        renderTimeline();
    });
    container.appendChild(endThumb);

    updateTimelineTime();
}

function updateTimelineTime() {
    const total = ((projectData.images || []).length + 1) * (SLIDE_DURATION / 1000);
    const current = showingEndScreen
        ? (projectData.images || []).length * (SLIDE_DURATION / 1000)
        : currentImageIndex * (SLIDE_DURATION / 1000);
    $('timelineTime').textContent = formatTime(current) + ' / ' + formatTime(total);
}

function formatTime(s) {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
}

// ---- QR Code ----
async function generateQrCode() {
    const url = ($('qrUrl')?.value || '').trim();
    if (!url) return;
    try {
        let fullUrl = url;
        if (!fullUrl.startsWith('http')) fullUrl = 'https://' + fullUrl;
        const resp = await fetch(`/api/qrcode?url=${encodeURIComponent(fullUrl)}`);
        const data = await resp.json();
        if (data.qrCode) {
            qrCodeDataUrl = data.qrCode;
            $('qrImage').src = data.qrCode;
            $('qrPreview').style.display = '';
            // Preload as Image object for canvas rendering
            const img = new Image();
            img.onload = () => { preloadedQrImage = img; drawCurrentFrame(); };
            img.src = data.qrCode;
        }
    } catch (e) { console.error('QR error:', e); }
}



// ============================================
// VIDEO EXPORT — Records canvas + audio
// ============================================
async function exportVideo() {
    const btn = $('saveBtn');
    btn.disabled = true;
    btn.textContent = 'Preparing...';

    const images = projectData.images || [];
    if (!images.length) { showToast('No images'); btn.disabled = false; btn.textContent = 'Save and continue'; return; }

    const voiceAudioUrl = projectData.voiceAudioUrl;

    try {
        const canvas = document.createElement('canvas');
        canvas.width = 1280;
        canvas.height = 720;
        const ctx = canvas.getContext('2d');
        const stream = canvas.captureStream(30);

        // Audio
        let audioEl = null;
        if (voiceAudioUrl) {
            try {
                audioEl = new Audio(voiceAudioUrl);
                await new Promise((res, rej) => { audioEl.oncanplay = res; audioEl.onerror = rej; audioEl.load(); });
                const audioCtx = new AudioContext();
                const source = audioCtx.createMediaElementSource(audioEl);
                const dest = audioCtx.createMediaStreamDestination();
                source.connect(dest);
                source.connect(audioCtx.destination);
                dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
            } catch (e) { console.log('Audio track skipped:', e); audioEl = null; }
        }

        const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 5000000 });
        const chunks = [];
        recorder.ondataavailable = (e) => chunks.push(e.data);
        recorder.onstop = () => {
            const blob = new Blob(chunks, { type: 'video/webm' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${projectData.companyName || 'ad'}_vibe_studio.webm`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            btn.disabled = false;
            btn.textContent = 'Save and continue';
            showToast('Video exported!', 'success');
        };

        recorder.start();
        if (audioEl) audioEl.play().catch(() => { });

        // Render each slide with transitions + Ken Burns zoom
        for (let i = 0; i < images.length; i++) {
            btn.textContent = `Rendering ${i + 1}/${images.length + 1}...`;

            // Show slide for duration minus transition
            const holdTime = SLIDE_DURATION - TRANSITION_DURATION;
            const slideStartT = performance.now();
            while (performance.now() - slideStartT < holdTime) {
                const zp = (performance.now() - slideStartT) / SLIDE_DURATION;
                ctx.fillStyle = '#000';
                ctx.fillRect(0, 0, 1280, 720);
                drawSlideExport(ctx, i, 1.0, zp);
                drawBottomBannerExport(ctx);
                await new Promise(r => requestAnimationFrame(r));
            }

            // Crossfade to next
            const nextIdx = (i + 1 < images.length) ? i + 1 : -1;
            const transStart = performance.now();
            while (performance.now() - transStart < TRANSITION_DURATION) {
                const t = (performance.now() - transStart) / TRANSITION_DURATION;
                const et = t * t * (3 - 2 * t);
                const totalElapsed = (performance.now() - slideStartT) / SLIDE_DURATION;
                ctx.fillStyle = '#000';
                ctx.fillRect(0, 0, 1280, 720);
                drawSlideExport(ctx, i, 1.0 - et, totalElapsed);
                if (nextIdx >= 0) {
                    drawSlideExport(ctx, nextIdx, et, t * (TRANSITION_DURATION / SLIDE_DURATION));
                    drawBottomBannerExport(ctx);
                } else {
                    ctx.save();
                    ctx.globalAlpha = et;
                    drawEndScreen(ctx, 1280, 720);
                    ctx.restore();
                }
                await new Promise(r => requestAnimationFrame(r));
            }
        }

        // Hold end screen
        btn.textContent = 'Rendering end screen...';
        const endStart = performance.now();
        while (performance.now() - endStart < END_SCREEN_DURATION) {
            drawEndScreen(ctx, 1280, 720);
            await new Promise(r => requestAnimationFrame(r));
        }

        recorder.stop();
        if (audioEl) audioEl.pause();

    } catch (e) {
        console.error('Export error:', e);
        showToast('Export failed: ' + e.message);
        btn.disabled = false;
        btn.textContent = 'Save and continue';
    }
}

function drawSlideExport(ctx, index, alpha, zoomProgress) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const img = preloadedImages[index];
    if (img) {
        const zp = typeof zoomProgress === 'number' ? zoomProgress : 0.5;
        const zoomIn = (index % 2 === 0);
        const zoom = zoomIn ? 1.0 + ZOOM_AMOUNT * zp : 1.0 + ZOOM_AMOUNT * (1.0 - zp);
        const baseScale = Math.max(1280 / img.width, 720 / img.height);
        const scale = baseScale * zoom;
        const iw = img.width * scale, ih = img.height * scale;
        ctx.drawImage(img, (1280 - iw) / 2, (720 - ih) / 2, iw, ih);
    } else {
        ctx.fillStyle = '#12132a';
        ctx.fillRect(0, 0, 1280, 720);
    }
    ctx.restore();
}

function drawBottomBannerExport(ctx) {
    drawBottomBanner(ctx, 1280, 720);
}

// ---- Event Listeners ----
function setupEventListeners() {
    $('studioClose').addEventListener('click', () => {
        if (confirm('Leave studio? Unsaved changes will be lost.')) window.location.href = '/';
    });

    $('previewPlayBtn').addEventListener('click', togglePlay);
    $('timelinePlayBtn').addEventListener('click', togglePlay);

    $('modalClose').addEventListener('click', closeImageModal);
    $('imageModal').addEventListener('click', (e) => { if (e.target === $('imageModal')) closeImageModal(); });

    // Image upload for replacement
    $('imageUploadInput').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            if (replacingImageIndex >= 0) {
                projectData.images[replacingImageIndex] = ev.target.result;
                sessionStorage.setItem('vibeStudioData', JSON.stringify(projectData));
                const img = new Image();
                img.onload = () => { preloadedImages[replacingImageIndex] = img; drawCurrentFrame(); };
                img.src = ev.target.result;
                closeImageModal();
                renderSlideshow();
                renderTimeline();
            }
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    });

    // Logo upload
    const handleLogoUpload = () => $('logoUploadInput').click();
    $('uploadLogoBtn').addEventListener('click', handleLogoUpload);
    $('uploadEndLogoBtn').addEventListener('click', handleLogoUpload);
    $('logoUploadInput').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            projectData.logo = ev.target.result;
            $('bannerLogoImg').src = ev.target.result;
            $('endLogoImg').src = ev.target.result;
            $('bannerLogoText').textContent = 'Custom logo uploaded';
            $('endLogoText').textContent = 'Custom logo uploaded';
            const img = new Image();
            img.onload = () => { preloadedImages['logo'] = img; drawCurrentFrame(); };
            img.src = ev.target.result;
            sessionStorage.setItem('vibeStudioData', JSON.stringify(projectData));
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    });

    // Accent color
    $('accentColorPicker').addEventListener('input', (e) => {
        accentColor = e.target.value;
        $('accentSwatch').style.background = accentColor;
        $('accentHex').textContent = accentColor;
        $('endAccentColorPicker').value = accentColor;
        $('endAccentSwatch').style.background = accentColor;
        $('endAccentHex').textContent = accentColor;
        drawCurrentFrame();
    });
    $('endAccentColorPicker').addEventListener('input', (e) => {
        accentColor = e.target.value;
        $('endAccentSwatch').style.background = accentColor;
        $('endAccentHex').textContent = accentColor;
        $('accentColorPicker').value = accentColor;
        $('accentSwatch').style.background = accentColor;
        $('accentHex').textContent = accentColor;
        drawCurrentFrame();
    });

    // Live preview on field edits
    ['bannerCompanyName', 'bannerPhone', 'bannerWebsite', 'bannerAddress'].forEach(id => {
        $(id).addEventListener('input', () => drawCurrentFrame());
    });
    $('bannerAddress').addEventListener('input', () => {
        $('addressMissing').style.display = $('bannerAddress').value ? 'none' : '';
        $('endAddress').value = $('bannerAddress').value;
    });

    // Sync banner ↔ end screen
    $('bannerCompanyName').addEventListener('input', () => { $('endCompanyName').value = $('bannerCompanyName').value; });
    $('bannerPhone').addEventListener('input', () => { $('endPhone').value = $('bannerPhone').value; });
    $('bannerWebsite').addEventListener('input', () => { $('endWebsite').value = $('bannerWebsite').value; });
    $('endCompanyName').addEventListener('input', () => { $('bannerCompanyName').value = $('endCompanyName').value; drawCurrentFrame(); });
    $('endPhone').addEventListener('input', () => { $('bannerPhone').value = $('endPhone').value; drawCurrentFrame(); });
    $('endWebsite').addEventListener('input', () => { $('bannerWebsite').value = $('endWebsite').value; drawCurrentFrame(); });
    $('endAddress').addEventListener('input', () => { $('bannerAddress').value = $('endAddress').value; drawCurrentFrame(); });

    // QR code
    $('generateQrBtn').addEventListener('click', generateQrCode);

    // Music
    document.querySelectorAll('.music-track').forEach(track => {
        track.addEventListener('click', () => {
            document.querySelectorAll('.music-track').forEach(t => t.classList.remove('active'));
            track.classList.add('active');
            selectedMusic = track.dataset.track;
        });
    });

    // Voice Feature - Auto-populate from project data
    const voiceCompanyName = $('voiceCompanyName');
    const voiceDescription = $('voiceDescription');
    const voiceWebsite = $('voiceWebsite');
    const voicePhone = $('voicePhone');
    
    if (projectData.companyName) voiceCompanyName.value = projectData.companyName;
    if (projectData.description) voiceDescription.value = projectData.description;
    if (projectData.website) voiceWebsite.value = projectData.website;
    if (projectData.phone) voicePhone.value = projectData.phone;

    let voiceData = { script: '', audioUrl: '', filename: '' };
    
    // Auto-generate voice on page load if company name exists
    async function autoGenerateVoice() {
        const companyName = $('voiceCompanyName').value.trim();
        if (!companyName || voiceData.audioUrl) return;

        $('generateVoiceBtn').disabled = true;
        $('generateVoiceBtn').innerHTML = '<span class="loading"></span> Generating...';

        try {
            // Check if we're on Netlify (static hosting)
            const isNetlify = window.location.hostname.includes('netlify.app');
            const apiUrl = isNetlify ? '/.netlify/functions/voice' : '/api/voice/generate';
            
            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    companyName,
                    description: $('voiceDescription').value.trim(),
                    website: $('voiceWebsite').value.trim(),
                    phone: $('voicePhone').value.trim()
                })
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
                throw new Error(errorData.error || 'Voice generation failed');
            }

            const data = await response.json();

            voiceData = data;
            $('scriptText').textContent = data.script;
            
            // Handle audio differently for Netlify vs server
            if (data.audioData) {
                // Netlify returns base64 audio data
                $('voiceAudioPlayer').src = data.audioData;
            } else {
                // Server returns audio URL
                $('voiceAudioPlayer').src = data.audioUrl;
            }
            
            $('voiceResult').style.display = 'block';
            
            // Auto-add to video
            projectData.voiceScript = voiceData.script;
            projectData.voiceAudioUrl = data.audioData || data.audioUrl;
            sessionStorage.setItem('vibeStudioData', JSON.stringify(projectData));
            
            showToast('Voice auto-generated and added to video!', 'success');
        } catch (error) {
            console.error('Auto voice generation error:', error);
            showToast(error.message || 'Voice generation failed', 'error');
        } finally {
            $('generateVoiceBtn').disabled = false;
            $('generateVoiceBtn').innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 1a4 4 0 0 1 4 4v7a4 4 0 1 1-8 0V5a4 4 0 0 1 4-4z" />
                <path d="M19 10v2a7 7 0 1 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="23" />
                <line x1="8" y1="23" x2="16" y2="23" />
            </svg> Generate Voice & Script`;
        }
    }

    // Auto-generate on first visit to voice panel
    if (projectData.companyName && !projectData.voiceAudioUrl) {
        setTimeout(autoGenerateVoice, 500);
    } else if (projectData.voiceAudioUrl) {
        // Load existing voice
        voiceData = { script: projectData.voiceScript || '', audioUrl: projectData.voiceAudioUrl || '', filename: '' };
        if (voiceData.script) {
            $('scriptText').textContent = voiceData.script;
            $('voiceAudioPlayer').src = voiceData.audioUrl;
            $('voiceResult').style.display = 'block';
        }
    }
    
    $('generateVoiceBtn').addEventListener('click', async () => {
        const companyName = $('voiceCompanyName').value.trim();
        if (!companyName) {
            showToast('Please enter a company name', 'error');
            return;
        }

        $('generateVoiceBtn').disabled = true;
        $('generateVoiceBtn').innerHTML = '<span class="loading"></span> Generating...';

        try {
            // Check if we're on Netlify (static hosting)
            const isNetlify = window.location.hostname.includes('netlify.app');
            const apiUrl = isNetlify ? '/.netlify/functions/voice' : '/api/voice/generate';
            
            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    companyName,
                    description: $('voiceDescription').value.trim(),
                    website: $('voiceWebsite').value.trim(),
                    phone: $('voicePhone').value.trim()
                })
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
                throw new Error(errorData.error || 'Voice generation failed');
            }

            const data = await response.json();

            voiceData = data;
            $('scriptText').textContent = data.script;
            
            // Handle audio differently for Netlify vs server
            if (data.audioData) {
                // Netlify returns base64 audio data
                $('voiceAudioPlayer').src = data.audioData;
            } else {
                // Server returns audio URL
                $('voiceAudioPlayer').src = data.audioUrl;
            }
            
            $('voiceResult').style.display = 'block';
            
            // Auto-add to video
            projectData.voiceScript = voiceData.script;
            projectData.voiceAudioUrl = data.audioData || data.audioUrl;
            sessionStorage.setItem('vibeStudioData', JSON.stringify(projectData));
            
            showToast('Voice & script generated!', 'success');
        } catch (error) {
            console.error('Voice generation error:', error);
            showToast(error.message || 'Voice generation failed', 'error');
        } finally {
            $('generateVoiceBtn').disabled = false;
            $('generateVoiceBtn').innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 1a4 4 0 0 1 4 4v7a4 4 0 1 1-8 0V5a4 4 0 0 1 4-4z" />
                <path d="M19 10v2a7 7 0 1 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="23" />
                <line x1="8" y1="23" x2="16" y2="23" />
            </svg> Generate Voice & Script`;
        }
    });

    $('regenerateVoiceBtn').addEventListener('click', () => {
        $('generateVoiceBtn').click();
    });

    $('useVoiceBtn').addEventListener('click', () => {
        if (!voiceData.audioUrl) {
            showToast('Please generate voice first', 'error');
            return;
        }
        projectData.voiceScript = voiceData.script;
        projectData.voiceAudioUrl = voiceData.audioUrl;
        sessionStorage.setItem('vibeStudioData', JSON.stringify(projectData));
        showToast('Voice added to video!', 'success');
    });



    // Add image
    $('addImageBtn').addEventListener('click', () => {
        const tempInput = document.createElement('input');
        tempInput.type = 'file';
        tempInput.accept = 'image/*';
        tempInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (ev) => {
                const newIdx = projectData.images.length;
                projectData.images.push(ev.target.result);
                sessionStorage.setItem('vibeStudioData', JSON.stringify(projectData));
                const img = new Image();
                img.onload = () => { preloadedImages[newIdx] = img; renderSlideshow(); renderTimeline(); };
                img.src = ev.target.result;
            };
            reader.readAsDataURL(file);
        });
        tempInput.click();
    });

    // Save & Export
    $('saveBtn').addEventListener('click', exportVideo);
}

// ---- Toast ----
function showToast(message, type = 'error') {
    const t = $('toast');
    t.textContent = message;
    t.className = 'toast ' + type + ' show';
    setTimeout(() => t.classList.remove('show'), 4000);
}
