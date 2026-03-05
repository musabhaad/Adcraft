const fetch = require('node-fetch');

exports.handler = async (event, context) => {
    try {
        const { companyName, description, website, phone, address } = JSON.parse(event.body);
        if (!companyName) {
            return {
                statusCode: 400,
                body: JSON.stringify({ error: 'Company name is required' })
            };
        }

        const openaiKey = process.env.OPENAI_API_KEY;
        const deepgramKey = process.env.DEEPGRAM_API_KEY;
        
        if (!openaiKey) {
            return {
                statusCode: 500,
                body: JSON.stringify({ error: 'OpenAI API key not configured' })
            };
        }
        if (!deepgramKey) {
            return {
                statusCode: 500,
                body: JSON.stringify({ error: 'Deepgram API key not configured' })
            };
        }

        // Generate script using OpenAI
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
            return {
                statusCode: scriptResponse.status,
                body: JSON.stringify({ error: 'Script generation failed' })
            };
        }

        const scriptData = await scriptResponse.json();
        const script = scriptData.choices?.[0]?.message?.content?.trim() || '';
        
        if (!script) {
            return {
                statusCode: 500,
                body: JSON.stringify({ error: 'Generated script is empty' })
            };
        }

        // Convert to speech using Deepgram
        const model = 'aura-2-thalia-en';
        const ttsResponse = await fetch(`https://api.deepgram.com/v1/speak?model=${model}`, {
            method: 'POST',
            headers: {
                'Authorization': `Token ${deepgramKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ text })
        });

        if (!ttsResponse.ok) {
            return {
                statusCode: ttsResponse.status,
                body: JSON.stringify({ error: 'TTS generation failed' })
            };
        }

        const audioBuffer = await ttsResponse.buffer();
        const filename = `voice_${Date.now()}.mp3`;
        
        // Return audio as base64 for client-side use
        const audioBase64 = audioBuffer.toString('base64');

        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                script,
                audioData: `data:audio/mpeg;base64,${audioBase64}`,
                filename,
                duration: Math.ceil(script.split(/\s+/).length * 2.5)
            })
        };

    } catch (error) {
        return {
            statusCode: 500,
            body: JSON.stringify({ error: 'Voice generation failed: ' + error.message })
        };
    }
};
