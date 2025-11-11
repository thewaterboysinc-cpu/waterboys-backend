const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({
  origin: [
    'http://localhost:3000',
    'http://localhost:8000',
    'https://localhost:3000',
        'https://chipper-stardust-3eeebf.netlify.app',
    process.env.FRONTEND_URL || '*'
  ],
  credentials: true
}));
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-this-12345';

const verifyToken = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  
  if (!token) {
    return res.status(401).json({ error: 'No token provided' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Invalid token' });
  }
};

app.post('/auth/register', async (req, res) => {
  try {
    const { email, password, fullName, phone } = req.body;

    if (!email || !password || !fullName) {
      return res.status(400).json({ error: 'Email, password, and name required' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const existingUser = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existingUser.rows.length > 0) {
      return res.status(400).json({ error: 'Email already registered' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await pool.query(
      'INSERT INTO users (email, password_hash, full_name, phone) VALUES ($1, $2, $3, $4) RETURNING id, email, full_name',
      [email, hashedPassword, fullName, phone || null]
    );

    const user = result.rows[0];

    const token = jwt.sign(
      { id: user.id, email: user.email },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.status(201).json({
      message: 'User registered successfully',
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name
      }
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    const userResult = await pool.query('SELECT id, email, password_hash, full_name FROM users WHERE email = $1', [email]);
    
    if (userResult.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = userResult.rows[0];

    const passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    const membershipResult = await pool.query(
      'SELECT id, tier, active FROM memberships WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
      [user.id]
    );

    const membership = membershipResult.rows[0] || null;

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        membership: membership ? { id: membership.id, tier: membership.tier, active: membership.active } : null
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/user/profile', verifyToken, async (req, res) => {
  try {
    const userId = req.user.id;

    const userResult = await pool.query(
      'SELECT id, email, full_name, phone, created_at FROM users WHERE id = $1',
      [userId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = userResult.rows[0];

    const membershipResult = await pool.query(
      'SELECT id, tier, active, created_at, renewal_date FROM memberships WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
      [userId]
    );

    const membership = membershipResult.rows[0] || null;

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        phone: user.phone,
        createdAt: user.created_at
      },
      membership: membership ? {
        id: membership.id,
        tier: membership.tier,
        active: membership.active,
        renewalDate: membership.renewal_date,
        createdAt: membership.created_at
      } : null
    });
  } catch (error) {
    console.error('Profile error:', error);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

app.post('/membership/create', verifyToken, async (req, res) => {
  try {
    const { tier } = req.body;
    const userId = req.user.id;

    if (!['basic', 'premium', 'vip'].includes(tier)) {
      return res.status(400).json({ error: 'Invalid membership tier' });
    }

    const renewalDate = new Date();
    renewalDate.setDate(renewalDate.getDate() + 30);

    const result = await pool.query(
      'INSERT INTO memberships (user_id, tier, active, renewal_date) VALUES ($1, $2, $3, $4) RETURNING id, tier, active, renewal_date',
      [userId, tier, true, renewalDate]
    );

    const membership = result.rows[0];

    res.status(201).json({
      message: 'Membership created successfully',
      membership: {
        id: membership.id,
        tier: membership.tier,
        active: membership.active,
        renewalDate: membership.renewal_date
      }
    });
  } catch (error) {
    console.error('Membership creation error:', error);
    res.status(500).json({ error: 'Failed to create membership' });
  }
});

app.get('/membership/current', verifyToken, async (req, res) => {
  try {
    const userId = req.user.id;

    const result = await pool.query(
      'SELECT id, tier, active, created_at, renewal_date FROM memberships WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
      [userId]
    );

    if (result.rows.length === 0) {
      return res.json({ membership: null });
    }

    const membership = result.rows[0];

    res.json({
      membership: {
        id: membership.id,
        tier: membership.tier,
        active: membership.active,
        createdAt: membership.created_at,
        renewalDate: membership.renewal_date
      }
    });
  } catch (error) {
    console.error('Get membership error:', error);
    res.status(500).json({ error: 'Failed to fetch membership' });
  }
});

app.post('/booking/create', verifyToken, async (req, res) => {
  try {
    const { address, vehicle, service, distance, addons, paymentMethod } = req.body;
    const userId = req.user.id;

    if (!address || !vehicle || !service) {
      return res.status(400).json({ error: 'Address, vehicle, and service required' });
    }

    let basePrice = 0;
    switch (service) {
      case 'express-wash': basePrice = 20; break;
      case 'basic-detail': basePrice = 40; break;
      case 'full-detail': basePrice = 80; break;
      default: basePrice = 50;
    }

    const distanceCharge = distance > 5 ? (distance - 5) * 2 : 0;
    const addonsTotal = addons ? addons.length * 10 : 0;
    const totalPrice = basePrice + distanceCharge + addonsTotal;

    const result = await pool.query(
      `INSERT INTO bookings (user_id, address, vehicle, service_type, distance, addons, total_price, payment_method, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, user_id, address, vehicle, service_type, distance, addons, total_price, payment_method, status, created_at`,
      [userId, address, vehicle, service, distance, JSON.stringify(addons || []), totalPrice, paymentMethod, 'pending']
    );

    const booking = result.rows[0];

    res.status(201).json({
      message: 'Booking created successfully',
      booking: {
        id: booking.id,
        address: booking.address,
        vehicle: booking.vehicle,
        serviceType: booking.service_type,
        distance: booking.distance,
        addons: booking.addons,
        totalPrice: booking.total_price,
        paymentMethod: booking.payment_method,
        status: booking.status,
        createdAt: booking.created_at
      }
    });
  } catch (error) {
    console.error('Booking creation error:', error);
    res.status(500).json({ error: 'Failed to create booking' });
  }
});

app.get('/booking/list', verifyToken, async (req, res) => {
  try {
    const userId = req.user.id;

    const result = await pool.query(
      `SELECT id, address, vehicle, service_type, distance, total_price, payment_method, status, scheduled_date, created_at
       FROM bookings WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [userId]
    );

    const bookings = result.rows.map(b => ({
      id: b.id,
      address: b.address,
      vehicle: b.vehicle,
      serviceType: b.service_type,
      distance: b.distance,
      totalPrice: b.total_price,
      paymentMethod: b.payment_method,
      status: b.status,
      scheduledDate: b.scheduled_date,
      createdAt: b.created_at
    }));

    res.json({ bookings });
  } catch (error) {
    console.error('Get bookings error:', error);
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
});

app.get('/booking/:id', verifyToken, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const result = await pool.query(
      `SELECT id, user_id, address, vehicle, service_type, distance, addons, total_price, payment_method, status, scheduled_date, detailer_id, created_at
       FROM bookings WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const booking = result.rows[0];

    res.json({
      booking: {
        id: booking.id,
        address: booking.address,
        vehicle: booking.vehicle,
        serviceType: booking.service_type,
        distance: booking.distance,
        addons: booking.addons,
        totalPrice: booking.total_price,
        paymentMethod: booking.payment_method,
        status: booking.status,
        scheduledDate: booking.scheduled_date,
        detailerId: booking.detailer_id,
        createdAt: booking.created_at
      }
    });
  } catch (error) {
    console.error('Get booking error:', error);
    res.status(500).json({ error: 'Failed to fetch booking' });
  }
});

app.patch('/booking/:id/status', verifyToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const userId = req.user.id;

    const validStatuses = ['pending', 'confirmed', 'in-progress', 'completed', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const bookingResult = await pool.query(
      'UPDATE bookings SET status = $1 WHERE id = $2 AND user_id = $3 RETURNING id, status',
      [status, id, userId]
    );

    if (bookingResult.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    await pool.query(
      'INSERT INTO service_tracking (booking_id, status, timestamp) VALUES ($1, $2, NOW())',
      [id, status]
    );

    res.json({
      message: 'Booking status updated',
      booking: {
        id: bookingResult.rows[0].id,
        status: bookingResult.rows[0].status
      }
    });
  } catch (error) {
    console.error('Update booking error:', error);
    res.status(500).json({ error: 'Failed to update booking' });
  }
});

app.get('/detailers/available', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, specialty, rating, available FROM detailers WHERE available = true ORDER BY rating DESC'
    );

    const detailers = result.rows.map(d => ({
      id: d.id,
      name: d.name,
      specialty: d.specialty,
      rating: d.rating,
      available: d.available
    }));

    res.json({ detailers });
  } catch (error) {
    console.error('Get detailers error:', error);
    res.status(500).json({ error: 'Failed to fetch detailers' });
  }
});

app.patch('/booking/:id/assign-detailer', verifyToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { detailerId } = req.body;
    const userId = req.user.id;

    if (!detailerId) {
      return res.status(400).json({ error: 'Detailer ID required' });
    }

    const bookingCheck = await pool.query(
      'SELECT id FROM bookings WHERE id = $1 AND user_id = $2',
      [id, userId]
    );

    if (bookingCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const result = await pool.query(
      'UPDATE bookings SET detailer_id = $1 WHERE id = $2 RETURNING id, detailer_id',
      [detailerId, id]
    );

    res.json({
      message: 'Detailer assigned successfully',
      booking: {
        id: result.rows[0].id,
        detailerId: result.rows[0].detailer_id
      }
    });
  } catch (error) {
    console.error('Assign detailer error:', error);
    res.status(500).json({ error: 'Failed to assign detailer' });
  }
});

app.get('/booking/:id/tracking', verifyToken, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const bookingCheck = await pool.query(
      'SELECT id FROM bookings WHERE id = $1 AND user_id = $2',
      [id, userId]
    );

    if (bookingCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const result = await pool.query(
      'SELECT id, booking_id, status, timestamp FROM service_tracking WHERE booking_id = $1 ORDER BY timestamp ASC',
      [id]
    );

    const history = result.rows.map(h => ({
      id: h.id,
      status: h.status,
      timestamp: h.timestamp
    }));

    res.json({ history });
  } catch (error) {
    console.error('Get tracking error:', error);
    res.status(500).json({ error: 'Failed to fetch tracking history' });
  }
});

app.get('/health', (req, res) => {
  res.json({ status: 'Backend is running!' });
});

app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

pool.connect((err) => {
  if (err) {
    console.error('Database connection error:', err);
  } else {
    console.log('✅ Database connected');
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Backend server running on port ${PORT}`);
  console.log(`📊 Database: ${process.env.DATABASE_URL ? 'Connected' : 'Not configured'}`);
});

module.exports = app;
