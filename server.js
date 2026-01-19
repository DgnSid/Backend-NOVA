const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Connexion MongoDB
mongoose.connect(process.env.MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});
const db = mongoose.connection;
db.on('error', console.error.bind(console, 'MongoDB connection error:'));
db.once('open', () => {
  console.log('✅ Connected to MongoDB');
});

// Modèle Membre
const MemberSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true
  },
  role: {
    type: String,
    enum: ['m1', 'm2'],
    required: true
  }
});

// Modèle Équipe
const TeamSchema = new mongoose.Schema({
  teamName: {
    type: String,
    required: true,
    trim: true,
    unique: true
  },
  members: [MemberSchema],
  accessCode: {
    type: String,
    required: true,
    unique: true,
    uppercase: true,
    validate: {
      validator: function(v) {
        return /^[A-Z0-9]{6}$/.test(v);
      },
      message: 'Le code doit contenir exactement 6 caractères (lettres majuscules et chiffres)'
    }
  },
  registrationDate: {
    type: Date,
    default: Date.now
  },
  isActive: {
    type: Boolean,
    default: true
  },
  lastLogin: {
    type: Date
  }
}, {
  timestamps: true
});

// Index pour recherche rapide
TeamSchema.index({ accessCode: 1 });
TeamSchema.index({ 'members.email': 1 });
TeamSchema.index({ teamName: 1 });

const Team = mongoose.model('Team', TeamSchema);

// Routes API

// 1. Vérifier si un email, nom d'équipe ou code existe déjà
app.get('/api/check-availability', async (req, res) => {
  try {
    const { email, teamName, accessCode } = req.query;
    const conditions = [];
    
    if (email) {
      conditions.push({ 'members.email': email.toLowerCase() });
    }
    
    if (teamName) {
      conditions.push({ teamName: teamName });
    }
    
    if (accessCode) {
      conditions.push({ accessCode: accessCode.toUpperCase() });
    }
    
    let existing = null;
    if (conditions.length > 0) {
      existing = await Team.findOne({ $or: conditions });
    }
    
    res.json({
      available: !existing,
      existing: existing ? {
        field: existing.members.some(m => m.email === email?.toLowerCase()) ? 'email' : 
               existing.teamName === teamName ? 'teamName' : 'accessCode',
        value: existing.members.some(m => m.email === email?.toLowerCase()) ? email : 
              existing.teamName === teamName ? existing.teamName : existing.accessCode
      } : null
    });
  } catch (error) {
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// 2. Inscription d'une équipe avec 2 membres
app.post('/api/register', async (req, res) => {
  try {
    const { teamName, members, accessCode } = req.body;
    
    // Validation des champs requis
    if (!teamName || !members || members.length !== 2 || !accessCode) {
      return res.status(400).json({ 
        error: 'Le nom d\'équipe, 2 membres et un code d\'accès sont requis' 
      });
    }
    
    // Validation du code (6 caractères alphanumériques)
    const codeRegex = /^[A-Z0-9]{6}$/;
    if (!codeRegex.test(accessCode.toUpperCase())) {
      return res.status(400).json({ 
        error: 'Le code doit contenir exactement 6 caractères (lettres majuscules et chiffres)',
        field: 'accessCode'
      });
    }
    
    // Validation des membres
    const [m1, m2] = members;
    if (!m1.name || !m1.email || !m2.name || !m2.email) {
      return res.status(400).json({ error: 'Tous les champs des membres sont obligatoires' });
    }
    
    // Normaliser les emails
    m1.email = m1.email.toLowerCase();
    m2.email = m2.email.toLowerCase();
    const normalizedCode = accessCode.toUpperCase();
    
    // Vérifier si le nom d'équipe existe déjà
    const existingTeam = await Team.findOne({ teamName });
    if (existingTeam) {
      return res.status(409).json({ 
        error: 'Ce nom d\'équipe est déjà utilisé', 
        field: 'teamName' 
      });
    }
    
    // Vérifier si le code existe déjà
    const existingCode = await Team.findOne({ accessCode: normalizedCode });
    if (existingCode) {
      return res.status(409).json({ 
        error: 'Ce code est déjà utilisé', 
        field: 'accessCode' 
      });
    }
    
    // Vérifier si un email existe déjà dans n'importe quelle équipe
    const existingEmails = await Team.findOne({
      'members.email': { $in: [m1.email, m2.email] }
    });
    
    if (existingEmails) {
      // Trouver quel email est en double
      const duplicateEmail = existingEmails.members.find(m => 
        m.email === m1.email || m.email === m2.email
      );
      
      return res.status(409).json({ 
        error: `L'email ${duplicateEmail.email} est déjà utilisé dans une autre équipe`, 
        field: 'email',
        value: duplicateEmail.email
      });
    }
    
    // Créer l'équipe
    const team = new Team({
      teamName,
      members: [
        { name: m1.name, email: m1.email, role: 'm1' },
        { name: m2.name, email: m2.email, role: 'm2' }
      ],
      accessCode: normalizedCode,
      registrationDate: new Date()
    });
    
    // Sauvegarder dans la base de données
    await team.save();
    
    // Réponse avec succès
    res.status(201).json({
      success: true,
      message: 'Inscription de l\'équipe réussie',
      data: {
        id: team._id,
        teamName: team.teamName,
        members: team.members,
        accessCode: team.accessCode,
        registrationDate: team.registrationDate
      }
    });
    
  } catch (error) {
    console.error('Registration error:', error);
    
    if (error.code === 11000) {
      // Erreur de duplication MongoDB
      const field = Object.keys(error.keyPattern)[0];
      const fieldName = field === 'teamName' ? 'Nom d\'équipe' : 
                       field === 'accessCode' ? 'Code d\'accès' : 'Email';
      return res.status(409).json({ 
        error: `${fieldName} déjà utilisé`, 
        field 
      });
    }
    
    res.status(500).json({ error: 'Erreur lors de l\'inscription' });
  }
});

// 3. Vérification pour login (email + code)
app.post('/api/verify-code', async (req, res) => {
  try {
    const { email, accessCode } = req.body;
    
    if (!email || !accessCode) {
      return res.status(400).json({ error: 'Email et code requis' });
    }
    
    const normalizedEmail = email.toLowerCase();
    const normalizedCode = accessCode.toUpperCase();
    
    // Validation du format du code
    const codeRegex = /^[A-Z0-9]{6}$/;
    if (!codeRegex.test(normalizedCode)) {
      return res.status(400).json({ error: 'Format de code invalide' });
    }
    
    // Chercher l'équipe par code d'accès
    const team = await Team.findOne({ 
      accessCode: normalizedCode,
      isActive: true
    });
    
    if (!team) {
      return res.status(401).json({ error: 'Code invalide ou équipe non trouvée' });
    }
    
    // Vérifier si l'email fait partie des membres de l'équipe
    const member = team.members.find(m => m.email === normalizedEmail);
    
    if (!member) {
      return res.status(401).json({ error: 'Email non autorisé pour cette équipe' });
    }
    
    // Mettre à jour la dernière connexion
    team.lastLogin = new Date();
    await team.save();
    
    res.json({
      success: true,
      data: {
        id: team._id,
        name: member.name,
        teamName: team.teamName,
        email: member.email,
        role: member.role,
        accessCode: team.accessCode,
        members: team.members.map(m => ({
          name: m.name,
          email: m.email,
          role: m.role
        }))
      }
    });
    
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Erreur de connexion' });
  }
});

// 4. Vérifier la validité d'un code (pour vérification avant soumission)
app.post('/api/validate-code', async (req, res) => {
  try {
    const { accessCode } = req.body;
    
    if (!accessCode) {
      return res.status(400).json({ error: 'Code requis' });
    }
    
    const normalizedCode = accessCode.toUpperCase();
    const codeRegex = /^[A-Z0-9]{6}$/;
    
    if (!codeRegex.test(normalizedCode)) {
      return res.status(400).json({ 
        valid: false,
        error: 'Le code doit contenir exactement 6 caractères (lettres majuscules et chiffres)'
      });
    }
    
    // Vérifier si le code existe déjà
    const existingCode = await Team.findOne({ accessCode: normalizedCode });
    
    res.json({
      valid: !existingCode,
      message: existingCode ? 'Ce code est déjà utilisé' : 'Code disponible'
    });
    
  } catch (error) {
    res.status(500).json({ error: 'Erreur de validation' });
  }
});

// 5. Récupérer les informations d'une équipe par code
app.get('/api/team-by-code/:code', async (req, res) => {
  try {
    const normalizedCode = req.params.code.toUpperCase();
    const codeRegex = /^[A-Z0-9]{6}$/;
    
    if (!codeRegex.test(normalizedCode)) {
      return res.status(400).json({ error: 'Format de code invalide' });
    }
    
    const team = await Team.findOne({ 
      accessCode: normalizedCode,
      isActive: true 
    }).select('-__v');
    
    if (!team) {
      return res.status(404).json({ error: 'Équipe non trouvée' });
    }
    
    res.json({
      success: true,
      data: team
    });
    
  } catch (error) {
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// 6. Statistiques (admin)
app.get('/api/stats', async (req, res) => {
  try {
    const totalTeams = await Team.countDocuments();
    const activeTeams = await Team.countDocuments({ isActive: true });
    const totalMembers = await Team.aggregate([
      { $project: { memberCount: { $size: "$members" } } },
      { $group: { _id: null, total: { $sum: "$memberCount" } } }
    ]);
    
    res.json({
      success: true,
      data: {
        totalTeams,
        activeTeams,
        totalMembers: totalMembers[0]?.total || 0
      }
    });
    
  } catch (error) {
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Middleware d'erreur
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Erreur interne du serveur' });
});

// Route de test
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: 'API Nova Competition est en ligne',
    timestamp: new Date().toISOString()
  });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});