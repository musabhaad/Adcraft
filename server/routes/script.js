const express = require('express');
const router = express.Router();
const fetch = require('node-fetch');

router.post('/', async (req, res) => {
    try {
        const { companyName, description, website, phone, address } = req.body;
        if (!companyName) return res.status(400).json({ error: 'Company name is required' });

        const apiKey = process.env.OPENAI_API_KEY;
        if (!apiKey) return res.status(500).json({ error: 'OpenAI API key not configured' });

        const prompt = `You are a professional TV ad scriptwriter. Write a punchy, conversational 30-second voiceover script for this business:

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

        console.log(`📝 Generating ad script for: ${companyName}`);

        const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: 'gpt-4o-mini',
                messages: [
                    { role: 'system', content: 'You are an expert TV ad scriptwriter who creates compelling, professional 30-second voiceover scripts. Your scripts are concise, warm, and drive action.' },
                    { role: 'user', content: prompt }
                ],
                max_tokens: 200,
                temperature: 0.8
            })
        });

        if (!response.ok) {
            const errText = await response.text();
            console.error('OpenAI error:', errText);
            return res.status(response.status).json({ error: 'Script generation failed' });
        }

        const data = await response.json();
        const script = data.choices?.[0]?.message?.content?.trim() || '';

        console.log(`✅ Script generated (${script.split(/\s+/).length} words)`);
        res.json({ script });

    } catch (error) {
        console.error('Script generation error:', error);
        res.status(500).json({ error: 'Script generation failed: ' + error.message });
    }
});

module.exports = router;
