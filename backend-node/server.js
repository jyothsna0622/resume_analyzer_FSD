const express = require('express');
const multer = require('multer');
const axios = require('axios');
const cors = require('cors');
const fs = require('fs');
const FormData = require('form-data');
const cheerio = require('cheerio');

const app = express();
app.use(cors());
app.use(express.json());

// Configure Multer for temporary PDF storage
const upload = multer({ dest: 'uploads/' });

// Terminal Logging Middleware
app.use((req, res, next) => {
    console.log(`📡 [${new Date().toLocaleTimeString()}] ${req.method} -> ${req.url}`);
    next();
});

// [1] UPLOAD ROUTE (Handles Resume & JD)
app.post('/api/upload', upload.single('file'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: "No file uploaded" });

        const form = new FormData();
        form.append('file', fs.createReadStream(req.file.path), req.file.originalname);
        form.append('doc_type', req.body.doc_type);

        const response = await axios.post('http://127.0.0.1:8000/ingest', form, { 
            headers: { ...form.getHeaders() } 
        });

        // Delete local temp file after sending to Python
        fs.unlinkSync(req.file.path);
        res.json(response.data);
    } catch (e) {
        if (req.file) fs.unlinkSync(req.file.path); // Cleanup on error
        console.error("❌ Python Engine Connection Failed");
        res.status(500).json({ error: "AI Engine Offline" });
    }
});

// [2] AI ANALYSIS ROUTE
app.post('/api/analyze', async (req, res) => {
    try {
        const form = new FormData();
        form.append('type', req.body.type);
        if (req.body.target_role) form.append('target_role', req.body.target_role);

        const response = await axios.post('http://127.0.0.1:8000/analyze', form, { 
            headers: { ...form.getHeaders() } 
        });

        res.json(response.data);
    } catch (e) {
        console.error("❌ Python Analysis Request Failed");
        res.status(500).json({ result: "Python connection failed." });
    }
});

// [3] JOB SCRAPER (Optimized for exact roles)
app.get('/api/suggest-jobs', async (req, res) => {
    const role = req.query.role || "Machine Learning Engineer";
    
    // Strict search query for India, posted in last 7 days
    const url = `https://www.linkedin.com/jobs/search?keywords=%22${encodeURIComponent(role)}%22&location=India&f_TPR=r604800`;
    
    try {
        const resp = await axios.get(url, { 
            headers: { 
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36' 
            }, 
            timeout: 8000 
        });
        
        const $ = cheerio.load(resp.data);
        const jobs = [];
        
        $('.base-search-card').each((i, el) => {
            if (i < 5) {
                const title = $(el).find('.base-search-card__title').text().trim();
                const company = $(el).find('.base-search-card__subtitle').text().trim();
                const link = $(el).find('.base-card__full-link').attr('href');
                
                // Secondary filter: Ensure title matches the core role keyword
                const keyword = role.split(' ')[0].toLowerCase(); 
                if (title && title.toLowerCase().includes(keyword)) {
                    jobs.push({ title, company, link });
                }
            }
        });
        
        res.json({ jobs, searchUrl: url });
    } catch (e) {
        console.error("⚠️ Scraper limited. Sending direct search link.");
        res.json({ jobs: [], searchUrl: url });
    }
});

// [4] PEOPLE SCRAPER (With Fallback)
app.get('/api/suggest-people', async (req, res) => {
    const role = req.query.role || "Data Scientist";
    const url = `https://www.linkedin.com/pub/dir?title=${encodeURIComponent(role)}&location=India`;
    
    try {
        const resp = await axios.get(url, { 
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }, 
            timeout: 6000 
        });

        const $ = cheerio.load(resp.data);
        const people = [];
        
        $('.base-search-card').each((i, el) => {
            if (i < 5) {
                const name = $(el).find('.base-search-card__title').text().trim();
                const headline = $(el).find('.base-search-card__subtitle').text().trim();
                const profileUrl = $(el).find('.base-card__full-link').attr('href');
                if (name && profileUrl) people.push({ name, headline, profileUrl });
            }
        });

        res.json({ people, searchUrl: url });

    } catch (e) {
        res.json({ 
            people: [], 
            searchUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(role)}` 
        });
    }
});

app.listen(3000, '0.0.0.0', () => {
    console.log('--------------------------------------------');
    console.log('🚀 NODE MANAGER ACTIVE ON PORT 3000');
    console.log('📡 Listening for Frontend requests...');
    console.log('--------------------------------------------');
});