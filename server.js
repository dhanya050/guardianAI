require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const { GoogleGenerativeAI } = require("@google/generative-ai");
const path = require('path');
const cors = require('cors');

const app = express();
const upload = multer({ storage: multer.memoryStorage() });
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// --- 1. MONGODB CONNECTION ---
mongoose.connect(process.env.MONGO_URI)
    .then(() => console.log('✅ Guardian Memory (MongoDB) Connected'))
    .catch(err => console.error('❌ MongoDB Connection Error:', err));

const medicationSchema = new mongoose.Schema({
    drugName: String,
    dosage: String,
    status: { type: String, default: 'Active' }
});
const Medication = mongoose.model('Medication', medicationSchema);

// --- 2. API ROUTES ---

// READ: Get all meds
app.get('/api/meds', async (req, res) => {
    try {
        const meds = await Medication.find();
        res.json(meds);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch meds" });
    }
});

// CREATE & ANALYZE: Scan and check interactions
app.post('/analyze', upload.single('prescription'), async (req, res) => {
    // 🔥 PING TEST: This tells us if the frontend reached the backend
    console.log("🔥 /analyze route hit!");
    console.log("-> File Uploaded:", req.file ? "YES (" + req.file.originalname + ")" : "NO");
    console.log("-> Manual Text:", req.body.manualDrugs || "None");

    try {
        // Validation: Ensure we actually got some data
        if (!req.file && (!req.body.manualDrugs || req.body.manualDrugs.trim() === '')) {
            console.log("❌ Rejected: No data provided.");
            return res.status(400).json({ text: "ERROR: Please upload an image or type a drug name." });
        }

        // Fetch current cabinet context
        const currentMeds = await Medication.find();
        const medContext = currentMeds.map(m => m.drugName).join(', ');
        
        const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
        
        let contentPayload = [
            `You are GuardianAI, a clinical safety assistant. 
             Patient's current active medications: ${medContext || 'None'}. 
             New input to analyze: ${req.body.manualDrugs || 'Check the attached image'}. 
             TASK: Identify the drug names in the new input and check for dangerous interactions with the current medications. 
             Start your response with exactly "SAFE:" or "WARNING:" and give a concise medical explanation.`
        ];
        
        // Add image to AI payload if it exists
        if (req.file) {
            contentPayload.push({ inlineData: { data: req.file.buffer.toString("base64"), mimeType: req.file.mimetype } });
        }

        // Call Gemini API
        console.log("🧠 Asking Gemini for safety check...");
        const result = await model.generateContent(contentPayload);
        const aiText = result.response.text();
        console.log("✅ Gemini replied successfully.");

        // 💾 SAVE TO MONGODB: 
        // If they typed a drug manually, save it to the cabinet for the demo
        if (req.body.manualDrugs && req.body.manualDrugs.trim() !== "") {
            const newMed = new Medication({
                drugName: req.body.manualDrugs,
                dosage: "Per Rx", // Default placeholder
                status: "Active"
            });
            await newMed.save();
            console.log("💾 Saved to MongoDB:", req.body.manualDrugs);
        }

        res.json({ text: aiText });

    } catch (error) {
        console.error("❌ AI Analysis Error:", error);
        res.status(500).json({ text: `ERROR: Analysis failed. Backend says: ${error.message}` });
    }
});

// DELETE: Remove a medication
app.delete('/api/meds/:id', async (req, res) => {
    try {
        await Medication.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted" });
        console.log("🗑️ Deleted med ID:", req.params.id);
    } catch (err) {
        res.status(500).json({ error: "Delete failed" });
    }
});

// --- 3. SERVER START ---
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Guardian AI live at http://localhost:${PORT}`));