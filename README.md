# Stderr: Task Manager
 
A mobile app for assigning and tracking tasks across people, groups and AI agents.
 
## Architecture
 
- `mobile/`: the app, React Native with Expo (TypeScript)
- `server/`: API built with FastAPI, SQLModel and SQLite
 
## Running the server (Windows PowerShell)
 
```powershell
cd server
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
fastapi dev main.py
```
 
Set `JWT_SECRET`, `PASSWORD_PEPPER` and `TOTP_KEY` in `.env`. Generate each one separately:
 
```powershell
python -c "import secrets; print(secrets.token_hex(32))"
```
 
API documentation: http://127.0.0.1:8000/docs

Endpoint reference: [API.md](API.md)
 
## Running the app
 
```powershell
cd mobile
npm install
npx expo start
```
 
Set the server address in the `EXPO_PUBLIC_API_URL` variable.
 
## Task flow and rules
 
- The creator assigns a task to a user, a group or an agent.
- The deadline is a date, without a time.
- Agents are users marked with `is_agent`.
- At most 3 assignments in total: X → Y → Z → T.
- Only the current assignee can delegate. For a group, only the team lead (the group creator).
- Nobody receives the same task twice.
- The current assignee (for a group, any member) can mark it as done.
- On completion, all participants get a notification.
 
## Database
 
`users`, `groups`, `group_members`, `tasks`, `assignments`, `task_participants`, `task_keys`, `notifications`, `audit_log`, plus `recovery_codes`, `passkey_credentials` and `webauthn_challenges` for authentication.

![Database](docs/database.png)
 
## Security implemented on the server
 
- Passwords hashed with Argon2id; the hash is additionally encrypted with XChaCha20-Poly1305 (pepper).
- JWT authentication and two-factor authentication (TOTP).
- Tasks are accessible only to their participants.
- Audit log for password verification at login, task creation, delegation and completion.