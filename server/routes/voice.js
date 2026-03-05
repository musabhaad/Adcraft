const express = require('express');
const router = express.Router();
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');

router.post('/generate', async (req, res) => {
    try {
        const { companyName, description, website, phone, address } = req.body;
        if (!companyName) return res.status(400).json({ error: 'Company name is required' });

        // Check API keys
        const openaiKey = process.env.OPENAI_API_KEY;
        const deepgramKey = process.env.DEEPGRAM_API_KEY;
        
        if (!openaiKey) return res.status(500).json({ error: 'OpenAI API key not configured' });
        if (!deepgramKey) return res.status(500).json({ error: 'Deepgram API key not configured' });

        console.log(`🎙️ Starting voice generation for: ${companyName}`);

        // Step 1: Generate script using OpenAI
        const scriptPrompt = `You are a professional TV ad scriptwriter. Write a punchy, conversational 30-second voiceover script for this business:

Company: ${companyName}
${description ? `Description: ${description}` : ''}
${website ? `Website: ${website}` : ''}
${phone ? `Phone: ${phone}` : ''}
${address ? `Location: ${address}` : ''}

RULES:
- Maximum 75 words
- No hashtags, no emojis, no bullet points
- Sound like a human, not a robot
- Warm, inviting, conversational tone
- Highlight what makes them special
- End with a clear call to action (visit, call, or shop)
- Write ONLY the voiceover script, nothing else
- No quotation marks around the script`;

        console.log(`📝 Generating script...`);
        
        const scriptResponse = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${openaiKey}`
            },
            body: JSON.stringify({
                model: 'gpt-4o-mini',
                messages: [
                    { role: 'system', content: 'You are an expert TV ad scriptwriter who creates compelling, professional 30-second voiceover scripts. Your scripts are concise, warm, and drive action.' },
                    { role: 'user', content: scriptPrompt }
                ],
                max_tokens: 200,
                temperature: 0.8
            })
        });

        if (!scriptResponse.ok) {
            const errText = await scriptResponse.text();
            console.error('OpenAI error:', errText);
            return res.status(scriptResponse.status).json({ error: 'Script generation failed' });
        }

        const scriptData = await scriptResponse.json();
        const script = scriptData.choices?.[0]?.message?.content?.trim() || '';
        
        if (!script) {
            return res.status(500).json({ error: 'Generated script is empty' });
        }

        console.log(`✅ Script generated (${script.split(/\s+/).length} words)`);

        // Step 2: Convert script to speech using Deepgram
        console.log(`🎤 Converting to speech...`);
        
        const model = 'aura-2-thalia-en'; // Professional female voice
        const ttsResponse = await fetch(`https://api.deepgram.com/v1/speak?model=${model}`, {
            method: 'POST',
            headers: {
                'Authorization': `Token ${deepgramKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ text: script })
        });

        if (!ttsResponse.ok) {
            const errText = await ttsResponse.text();
            console.error('Deepgram error:', errText);
            return res.status(ttsResponse.status).json({ error: 'TTS generation failed: ' + errText });
        }

        const audioBuffer = await ttsResponse.buffer();
        const filename = `voice_${Date.now()}.mp3`;
        const tempDir = path.join(__dirname, '..', '..', 'temp');
        if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
        const filepath = path.join(tempDir, filename);
        fs.writeFileSync(filepath, audioBuffer);

        console.log(`✅ Voice generated: ${filename} (${(audioBuffer.length / 1024).toFixed(1)} KB)`);

        res.json({
            script,
            audioUrl: `/temp/${filename}`,
            filename,
            duration: Math.ceil(script.split(/\s+/).length * 2.5) // Estimated duration in seconds
        });

    } catch (error) {
        console.error('Voice generation error:', error);
        res.status(500).json({ error: 'Voice generation failed: ' + error.message });
    }
});

// Get available voice models
router.get('/models', async (req, res) => {
    try {
        const models = [
            { id: 'aura-2-thalia-en', name: 'Thalia (Female)', description: 'Professional, warm female voice' },
            { id: 'aura-2-luna-en', name: 'Luna (Female)', description: 'Friendly, energetic female voice' },
            { id: 'aura-2-stella-en', name: 'Stella (Female)', description: 'Sophisticated female voice' },
            { id: 'aura-2-asterix-en', name: 'Asterix (Male)', description: 'Professional male voice' },
            { id: 'aura-2-orion-en', name: 'Orion (Male)', description: 'Deep, authoritative male voice' }
        ];
        
        res.json({ models });
    } catch (error) {
        console.error('Voice models error:', error);
        res.status(500).json({ error: 'Failed to get voice models' });
    }
});

module.exports = router;
