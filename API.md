# Stderr API

Base URL (local): `http://127.0.0.1:8000`. Bodies and responses are JSON.

Protected endpoints need the header `Authorization: Bearer <access_token>`. Tokens expire after 1 hour.

## Common errors

| Code | Meaning |
|---|---|
| 401 | Missing, invalid or expired token; wrong password or code |
| 403 | Logged in, but not allowed |
| 404 | Not found, or you have no access to it |
| 409 | Conflicts with the current state |
| 422 | Invalid or missing fields |
| 429 | Too many failed 2FA attempts |

## Authentication

### POST /auth/register
Creates an account. No token needed.

```json
{"username": "maria", "password": "at-least-12-chars", "public_key": "<hex>", "signing_key": "<hex>"}
```
- `username`: 3-32 characters, stored in lowercase. `password`: 12-128 characters.
- `public_key` (encryption) and `signing_key` (signatures): public keys generated on the device.

Returns `201` `{"id": 1, "username": "maria"}`. Errors: `409` username taken.

### POST /auth/login
Checks the password. No token needed. Body: `{"username": "...", "password": "..."}`.

The password alone never gives full access, because 2FA is mandatory:
- 2FA not set up: `requires_2fa_setup: true` and a setup token in `access_token` (15 minutes).
- 2FA set up: `requires_2fa: true` and a `challenge_token` (5 minutes).

### POST /auth/2fa/setup
Uses the **setup token**. Returns `secret` and `otpauth_uri` for an authenticator app. `400` if already enabled.

### POST /auth/2fa/confirm
Uses the **setup token**. Body: `{"code": "123456"}`. Returns `access_token` and `recovery_codes` (shown once).

### POST /auth/2fa/verify
Body: `{"challenge_token": "...", "code": "123456"}`. Returns `access_token`.

### POST /auth/2fa/recover
Body: `{"challenge_token": "...", "recovery_code": "..."}`. Resets 2FA and returns a new setup token.

### POST /auth/2fa/disable
Always returns `403`: 2FA cannot be disabled.

### Passkeys
- `POST /auth/passkey/register/begin` and `/finish` (access token): add a passkey.
- `POST /auth/passkey/login/begin` and `/finish`: log in with a passkey.

## Users

### GET /me
Returns the logged-in user: `{"id": 1, "username": "maria"}`.

### GET /users
All other users: `id`, `username`, `public_key`, `signing_key`, `is_agent`.

## Groups

### POST /groups
Body: `{"name": "design", "member_ids": [2, 3]}`. The creator becomes team lead (`owner_id`) and is added as a member.
Returns `201` with `id`, `name`, `owner_id`, `member_ids`. Errors: `404` unknown user.

### GET /groups
All groups, so that tasks can be assigned to any of them.

## Tasks

Task content is meant to be encrypted by the app; the server stores it as received.

### POST /tasks
Creates a task and makes the first assignment.

```json
{
  "ciphertext": "<hex>",
  "nonce": "<hex>",
  "deadline": "2026-12-31",
  "to_user_id": 2,
  "signature": "<hex>",
  "wrapped_keys": {"1": "<hex>", "2": "<hex>"}
}
```
- Send exactly one of `to_user_id` or `to_group_id`.
- `wrapped_keys`: one entry for the creator and one for every recipient (every group member).

Returns `201` `{"id": 1}`. Errors: `404` unknown recipient, `409` assigning to yourself or your own group, `422` past deadline or wrong keys.

### GET /tasks
Tasks you participate in, ordered by deadline. Each item has the fields below.

### GET /tasks/{id}
| Field | Meaning |
|---|---|
| `ciphertext`, `nonce` | encrypted content |
| `wrapped_key` | your copy of the task key |
| `deadline`, `status` | date; `in_progress` or `completed` |
| `current_position`, `my_position` | who has the task now; where you are (0 = creator) |
| `can_delegate`, `can_complete` | which buttons to show |
| `chain` | ordered assignments: `position`, `from_*`, `to_*`, `signature`, `created_at` |
| `creator_id`, `created_at`, `completed_at`, `completed_by` | history |

`404` if you are not a participant.

### POST /tasks/{id}/delegate
```json
{"to_user_id": 3, "signature": "<hex>", "wrapped_keys": {"3": "<hex>"}}
```
`wrapped_keys` contains only the **new** recipients.

Returns `{"id": 1, "current_position": 2}`. Errors:
- `403` you are not the current assignee, or not the team lead of the assigned group.
- `409` task completed, limit of 3 assignments reached, or a recipient already has the task.

### POST /tasks/{id}/complete
No body. Current assignee only (any member for a group). Completes the task for everyone and notifies all participants.
Returns `{"id": 1, "status": "completed"}`. `409` if you cannot complete it.

## Notifications

### GET /notifications
Your notifications, newest first: `id`, `user_id`, `task_id`, `type`, `read_at`, `created_at`.

### POST /notifications/{id}/read
Marks your notification as read. Returns `{"ok": true}`. `404` if it is not yours.

## Health

### GET /health
Returns `{"status": "ok"}`.
