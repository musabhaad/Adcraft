const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const express = require('express');
const cors = require('cors');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Serve static files
app.use(express.static(path.join(__dirname, '..', 'public')));

// Ensure temp and output directories exist
const tempDir = path.join(__dirname, '..', 'temp');
const outputDir = path.join(__dirname, '..', 'output');
if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

// API Routes
app.use('/api/scrape', require('./routes/scrape'));
app.use('/api/tts', require('./routes/tts'));
app.use('/api/script', require('./routes/script'));
app.use('/api/qrcode', require('./routes/qrcode'));
app.use('/api/video', require('./routes/video'));
app.use('/api/image-proxy', require('./routes/imageProxy'));
app.use('/api/voice', require('./routes/voice'));

// Serve temp files (for generated audio, images, etc.)
app.use('/temp', express.static(tempDir));
app.use('/output', express.static(outputDir));

// SPA fallback
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

app.get('/studio', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'studio.html'));
});

app.listen(PORT, () => {
  console.log(`\n🎬 Vibe Studio server running at http://localhost:${PORT}\n`);
});
