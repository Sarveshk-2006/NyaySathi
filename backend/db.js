const mysql = require('mysql2');
const { config } = require('./config/env');

let poolPromise = null;

if (config.mysql.configured) {
  const pool = mysql.createPool({
    host: config.mysql.host,
    port: config.mysql.port,
    user: config.mysql.user,
    password: config.mysql.password,
    database: config.mysql.database,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  });

  pool.getConnection((err, connection) => {
    if (err) {
      console.error('❌ Database connection failed:', err.message);
    } else {
      console.log('✅ Connected to MySQL database');
      connection.release();
    }
  });

  poolPromise = pool.promise();
} else {
  // Keep optional MySQL integration non-fatal when credentials are absent
  poolPromise = {
    query: async () => {
      throw new Error(
        'MySQL is not configured. Set MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, and MYSQL_DATABASE in backend/.env.'
      );
    },
  };
}

module.exports = poolPromise;
