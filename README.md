# Backend Project

This backend is built with Node.js, Express, MySQL, and session-based authentication.

## Setup

1. Copy `.env.example` to `.env`.
2. Update the database connection values in `.env`:
   - `DB_HOST`
   - `DB_USER`
   - `DB_PASSWORD`
   - `DB_NAME`
   - `SESSION_SECRET`
3. Install dependencies:
   ```bash
   npm install
   ```

## Run

- Start development server:
  ```bash
  npm run dev
  ```

- Or start normally:
  ```bash
  npm start
  ```

If `PORT 3000` is already in use, set `PORT=3001` in `.env` before starting.
