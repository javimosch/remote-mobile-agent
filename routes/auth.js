const express = require('express');
const User = require('../models/User');
const router = express.Router();

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password || password.length < 3) {
      return res.status(400).json({ error: 'Invalid credentials' });
    }

    let user = await User.findOne({ email });

    if (!user) {
      const userCount = await User.countDocuments();
      if (userCount === 0) {
        user = await User.create({ email, password, role: 'admin' });
      } else {
        return res.status(401).json({ error: 'Invalid credentials' });
      }
    } else {
      if (user.password !== password) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }
    }

    req.session.userId = user._id;
    req.session.email = user.email;
    req.session.role = user.role;

    res.json({ 
      success: true, 
      user: { 
        email: user.email, 
        role: user.role 
      } 
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

router.get('/me', (req, res) => {
  if (req.session && req.session.userId) {
    res.json({ 
      email: req.session.email, 
      role: req.session.role 
    });
  } else {
    res.status(401).json({ error: 'Not authenticated' });
  }
});

module.exports = router;
