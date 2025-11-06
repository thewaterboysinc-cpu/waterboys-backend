CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    phone VARCHAR(20),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_email ON users(email);

CREATE TABLE IF NOT EXISTS memberships (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tier VARCHAR(50) NOT NULL CHECK (tier IN ('basic', 'premium', 'vip')),
    active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    renewal_date TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_memberships_user_id ON memberships(user_id);

CREATE TABLE IF NOT EXISTS detailers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(20),
    specialty VARCHAR(255),
    rating DECIMAL(3,2) DEFAULT 5.00,
    available BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_detailers_available ON detailers(available);

CREATE TABLE IF NOT EXISTS bookings (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    detailer_id INT REFERENCES detailers(id) ON DELETE SET NULL,
    address TEXT NOT NULL,
    vehicle VARCHAR(100) NOT NULL,
    service_type VARCHAR(100) NOT NULL,
    distance DECIMAL(5,2),
    addons JSONB,
    total_price DECIMAL(8,2) NOT NULL,
    payment_method VARCHAR(50),
    status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'in-progress', 'completed', 'cancelled')),
    scheduled_date TIMESTAMP,
    acuity_id VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_bookings_user_id ON bookings(user_id);
CREATE INDEX idx_bookings_detailer_id ON bookings(detailer_id);
CREATE INDEX idx_bookings_status ON bookings(status);
CREATE INDEX idx_bookings_scheduled_date ON bookings(scheduled_date);

CREATE TABLE IF NOT EXISTS service_tracking (
    id SERIAL PRIMARY KEY,
    booking_id INT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    notes TEXT
);

CREATE INDEX idx_service_tracking_booking_id ON service_tracking(booking_id);

INSERT INTO detailers (name, email, phone, specialty, rating, available)
VALUES
    ('Mike Johnson', 'mike@waterboys.local', '555-0101', 'Full Detail Specialist', 4.95, true),
    ('Sarah Davis', 'sarah@waterboys.local', '555-0102', 'Quick Wash Expert', 4.90, true),
    ('Carlos Rodriguez', 'carlos@waterboys.local', '555-0103', 'Premium Detail Master', 4.98, true),
    ('Jessica Park', 'jessica@waterboys.local', '555-0104', 'Interior Specialist', 4.85, true),
    ('Marcus Thompson', 'marcus@waterboys.local', '555-0105', 'All-Around Pro', 4.92, true)
ON CONFLICT DO NOTHING;
