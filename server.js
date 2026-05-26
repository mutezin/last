import express from 'express'
import session from 'express-session'
import cors from 'cors'
import mysql from 'mysql2/promise'
import bcrypt from 'bcrypt'
import dotenv from 'dotenv'

dotenv.config()

const app = express()
const PORT = process.env.PORT || 3000

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'mk_cars',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
})

app.use(express.json())
app.use(
  cors({
    origin: 'http://localhost:5173',
    credentials: true,
  }),
)
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'mkcars-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 24 * 60 * 60 * 1000,
      sameSite: 'none',
      secure: false,
    },
  }),
)

const requireAuth = (req, res, next) => {
  if (req.session?.user) {
    return next()
  }
  return res.status(401).json({ error: 'Unauthorized' })
}

app.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' })
    }

    const [rows] = await pool.query(
      'SELECT u.UserID, u.EmployeeID, u.UserName, u.Passwords AS Password, e.FirstName, e.LastName, e.Email FROM mk_user u JOIN mk_employees e ON u.EmployeeID = e.EmployeeID WHERE u.UserName = ? LIMIT 1',
      [username],
    )

    if (!rows.length) {
      return res.status(401).json({ error: 'Invalid credentials.' })
    }

    const user = rows[0]
    const validPassword = await bcrypt.compare(password, user.Password)
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid credentials.' })
    }

    req.session.user = {
      userId: user.UserID,
      employeeId: user.EmployeeID,
      userName: user.UserName,
      fullName: `${user.FirstName} ${user.LastName}`,
      email: user.Email,
    }

    return res.json({ message: 'Login successful.', user: req.session.user })
  } catch (error) {
    console.error(error)
    return res.status(500).json({ error: 'Login failed.' })
  }
})

app.post('/api/logout', requireAuth, (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ error: 'Logout failed.' })
    }

    res.clearCookie('connect.sid', { sameSite: 'none', secure: false })
    return res.json({ message: 'Logged out successfully.' })
  })
})

app.get('/api/session', (req, res) => {
  if (req.session?.user) {
    return res.json({ authenticated: true, user: req.session.user })
  }
  return res.json({ authenticated: false })
})

app.get('/api/posts', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT PostID, PostName FROM mk_post ORDER BY PostName')
    return res.json(rows)
  } catch (error) {
    console.error(error)
    return res.status(500).json({ error: 'Unable to load post list.' })
  }
})

// Development-only endpoint to create a test user (only when NODE_ENV !== 'production')
if (process.env.NODE_ENV !== 'production') {
  app.post('/api/dev/create-test-user', async (req, res) => {
    const {
      userName,
      password,
      FirstName = 'Test',
      LastName = 'User',
      Email = 'test@example.com',
      Gender = 'Not specified',
      DateOfBirth = '1990-01-01',
    } = req.body

    if (!userName || !password) {
      return res.status(400).json({ error: 'userName and password are required.' })
    }

    try {
      const [empResult] = await pool.query(
        'INSERT INTO mk_employees (FirstName, LastName, Gender, DateOfBirth, Email) VALUES (?, ?, ?, ?, ?)',
        [FirstName, LastName, Gender, DateOfBirth, Email],
      )

      const employeeId = empResult.insertId
      const hashedPassword = await bcrypt.hash(password, 10)

      await pool.query('INSERT INTO mk_user (EmployeeID, UserName, Passwords) VALUES (?, ?, ?)', [employeeId, userName, hashedPassword])

      return res.status(201).json({ message: 'Test user created.', user: { userName, employeeId } })
    } catch (error) {
      console.error(error)
      return res.status(500).json({ error: 'Unable to create test user.' })
    }
  })
}

app.get('/api/employees', requireAuth, async (req, res) => {
  try {
    const search = req.query.search || ''
    let query = 'SELECT * FROM mk_employees'
    const params = []

    if (search) {
      query += ' WHERE FirstName LIKE ? OR LastName LIKE ? OR Email LIKE ? OR Department LIKE ? OR Position LIKE ?'
      const likeSearch = `%${search}%`
      params.push(likeSearch, likeSearch, likeSearch, likeSearch, likeSearch)
    }

    const [rows] = await pool.query(query, params)
    return res.json(rows)
  } catch (error) {
    console.error(error)
    return res.status(500).json({ error: 'Unable to load employees.' })
  }
})

app.get('/api/employees/:id', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM mk_employees WHERE EmployeeID = ?', [req.params.id])
    if (!rows.length) {
      return res.status(404).json({ error: 'Employee not found.' })
    }
    return res.json(rows[0])
  } catch (error) {
    console.error(error)
    return res.status(500).json({ error: 'Unable to load employee.' })
  }
})

app.post('/api/employees', requireAuth, async (req, res) => {
  try {
    const {
      PostID,
      FirstName,
      LastName,
      Gender,
      DateOfBirth,
      Email,
      PhoneNumber,
      Position,
      HireDate,
      Salary,
      Status,
      Department,
      Address,
      userName,
      password,
    } = req.body

    if (!FirstName || !LastName || !Email) {
      return res.status(400).json({ error: 'First name, last name and email are required.' })
    }

    const [result] = await pool.query(
      'INSERT INTO mk_employees (PostID, FirstName, LastName, Gender, DateOfBirth, Email, PhoneNumber, Position, HireDate, Salary, Status, Department, Address) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [PostID || null, FirstName, LastName, Gender, DateOfBirth, Email, PhoneNumber, Position, HireDate, Salary, Status, Department, Address],
    )

    const employeeId = result.insertId

    if (userName && password) {
      const hashedPassword = await bcrypt.hash(password, 10)
      await pool.query('INSERT INTO mk_user (EmployeeID, UserName, Passwords) VALUES (?, ?, ?)', [employeeId, userName, hashedPassword])
    }

    return res.status(201).json({ message: 'Employee created successfully.', employeeId })
  } catch (error) {
    console.error(error)
    return res.status(500).json({ error: 'Unable to save employee.' })
  }
})

app.put('/api/employees/:id', requireAuth, async (req, res) => {
  try {
    const {
      PostID,
      FirstName,
      LastName,
      Gender,
      DateOfBirth,
      Email,
      PhoneNumber,
      Position,
      HireDate,
      Salary,
      Status,
      Department,
      Address,
    } = req.body

    const [result] = await pool.query(
      'UPDATE mk_employees SET PostID = ?, FirstName = ?, LastName = ?, Gender = ?, DateOfBirth = ?, Email = ?, PhoneNumber = ?, Position = ?, HireDate = ?, Salary = ?, Status = ?, Department = ?, Address = ? WHERE EmployeeID = ?',
      [PostID || null, FirstName, LastName, Gender, DateOfBirth, Email, PhoneNumber, Position, HireDate, Salary, Status, Department, Address, req.params.id],
    )

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Employee not found.' })
    }

    return res.json({ message: 'Employee updated successfully.' })
  } catch (error) {
    console.error(error)
    return res.status(500).json({ error: 'Unable to update employee.' })
  }
})

app.delete('/api/employees/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM mk_user WHERE EmployeeID = ?', [req.params.id])
    const [result] = await pool.query('DELETE FROM mk_employees WHERE EmployeeID = ?', [req.params.id])

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Employee not found.' })
    }

    return res.json({ message: 'Employee removed successfully.' })
  } catch (error) {
    console.error(error)
    return res.status(500).json({ error: 'Unable to delete employee.' })
  }
})

app.use((err, req, res, next) => {
  console.error(err)
  return res.status(500).json({ error: 'Internal server error.' })
})

app.listen(PORT, () => {
  console.log(`Backend server listening at http://localhost:${PORT}`)
}).on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Update PORT in .env or stop the process using it.`)
  } else {
    console.error(error)
  }
  process.exit(1)
})
