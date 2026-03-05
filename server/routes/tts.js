const express = require('express');
const router = express.Router();
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');

router.post('/', async (req, res) => {
    try {
        const { text } = req.body;
        if (!text) return res.status(400).json({ error: 'Text is required' });

        const apiKey = process.env.DEEPGRAM_API_KEY;
        if (!apiKey) return res.status(500).json({ error: 'Deepgram API key not configured' });

        const model = 'aura-2-thalia-en';

        console.log(`🎙️ Generating TTS via Deepgram (${text.length} chars, model: ${model})`);

        const response = await fetch(`https://api.deepgram.com/v1/speak?model=${model}`, {
            method: 'POST',
            headers: {
                'Authorization': `Token ${apiKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ text })
        });

        if (!response.ok) {
            const errText = await response.text();
            console.error('Deepgram error:', errText);
            return res.status(response.status).json({ error: 'TTS generation failed: ' + errText });
        }

        const audioBuffer = await response.buffer();
        const filename = `tts_${Date.now()}.mp3`;
        const tempDir = path.join(__dirname, '..', '..', 'temp');
        if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
        const filepath = path.join(tempDir, filename);
        fs.writeFileSync(filepath, audioBuffer);

        console.log(`✅ TTS generated: ${filename} (${(audioBuffer.length / 1024).toFixed(1)} KB)`);
        res.json({ audioUrl: `/temp/${filename}`, filename });

    } catch (error) {
        console.error('TTS error:', error);
        res.status(500).json({ error: 'TTS generation failed: ' + error.message });
    }
});

module.exports = router;
