const express = require('express');
const router = express.Router();
const fetch = require('node-fetch');

// Proxy external images to avoid CORS issues on canvas
router.get('/', async (req, res) => {
    try {
        const { url } = req.query;
        if (!url) return res.status(400).send('URL required');

        const response = await fetch(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            },
            timeout: 10000
        });

        if (!response.ok) return res.status(response.status).send('Failed to fetch image');

        const contentType = response.headers.get('content-type') || 'image/jpeg';
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');

        const buffer = await response.buffer();
        res.send(buffer);
    } catch (error) {
        res.status(500).send('Proxy error: ' + error.message);
    }
});

module.exports = router;
