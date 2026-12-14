# Nova competition — Team registration API

Express + MongoDB API used to register teams of two for the **TechNova Challenge** and let them log in with an access code.

## Features

- **Registration** of a team with two members and a 6-character access code
- **Duplicate checks** on team name, access code and emails, with clear error messages per field (also enforced by unique indexes)
- **Login** with an email and the team's access code
- Availability check before submitting the form, team lookup by code, and basic stats

## API

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/check-availability` | Is this email, team name or code already used? |
| `POST` | `/api/register` | Register a team |
| `POST` | `/api/verify-code` | Log in with email + access code |
| `POST` | `/api/validate-code` | Check a code's format and availability |
| `GET` | `/api/team-by-code/:code` | Team details |
| `GET` | `/api/stats` | Number of teams and members |
| `GET` | `/api/health` | Health check |

## Stack

Node.js, Express, MongoDB (Mongoose)

## Run locally

```bash
npm install
echo "MONGODB_URI=mongodb://localhost:27017/nova" > .env
node server.js     # http://localhost:3001
```

## Author

**Sid DEGUENON**, full stack developer — [GitHub](https://github.com/DgnSid) · [LinkedIn](https://linkedin.com/in/sid-deguenon368561313)
