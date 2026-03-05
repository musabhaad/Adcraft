const express = require('express');
const router = express.Router();
const QRCode = require('qrcode');

router.get('/', async (req, res) => {
    try {
        const { url } = req.query;
        if (!url) return res.status(400).json({ error: 'URL parameter is required' });

        const qrDataUrl = await QRCode.toDataURL(url, {
            width: 256,
            margin: 2,
            color: {
                dark: '#000000',
                light: '#ffffff'
            },
            errorCorrectionLevel: 'M'
        });

        res.json({ qrCode: qrDataUrl });
    } catch (error) {
        console.error('QR code error:', error);
        res.status(500).json({ error: 'QR code generation failed: ' + error.message });
    }
});

module.exports = router;
