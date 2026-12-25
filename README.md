# SigmaGPT

SigmaGPT is a full-stack AI chat platform for private conversations, model selection, streamed responses, chat history, and realtime voice transcription.

![React](https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB)
![Node.js](https://img.shields.io/badge/Node.js-Express-339933?logo=nodedotjs&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb&logoColor=white)

**Live demo:** [https://full-stack-sigma-gpt-ai-platform.vercel.app/]

## Problem

SigmaGPT provides a single account-based interface for using multiple OpenRouter AI models, saving chat history, and converting microphone speech into text. It keeps chat threads private to the signed-in user instead of storing conversations in one shared local view.

## Key Features

- Email and password account registration and login
- Private chat threads with create, open, rename, and delete actions
- Selectable OpenRouter AI models
- Server-sent streaming for AI responses
- Markdown rendering and code syntax highlighting
- Realtime microphone transcription through OpenRouter
- Light and dark themes
- Recent chat history grouped by date
- Responsive sidebar and account navigation
- Health and status endpoints

## Tech Stack

| Tool | Role |
|---|---|
| React 19 | Frontend UI and client state |
| Vite | Frontend development server and production build |
| React Context | Shares authentication and chat state across components |
| React Markdown | Renders assistant replies as Markdown |
| rehype-highlight | Adds syntax highlighting to code blocks |
| Node.js | Runs the backend server |
| Express 5 | REST API, middleware, and HTTP routing |
| MongoDB | Stores users and chat threads |
| Mongoose | Defines schemas and database queries |
| bcryptjs | Password hashing and verification |
| JSON Web Token | Stateless user authentication |
| OpenRouter API | AI chat completions and realtime speech transcription |
| WebSockets (`ws`) | Relays realtime PCM audio and transcripts |
| Vite proxy | Forwards `/api` requests to the local backend during development |

## Architecture

The React frontend communicates with an Express REST API. The backend authenticates requests, reads or writes MongoDB data, and forwards AI chat requests to OpenRouter. Realtime voice input uses a short-lived backend ticket, then a WebSocket connection to relay PCM audio to OpenRouter and return transcript events.

```text
Browser
  ├── React UI
  ├── REST API requests
  └── Realtime WebSocket
           │
           ▼
Express backend
  ├── Authentication middleware
  ├── REST routes
  ├── WebSocket relay
  └── OpenRouter integration
           │
           ├── MongoDB
           └── OpenRouter API
```

## Folder Structure

```text
.
├── Backend/
│   ├── middleware/       # JWT authentication
│   ├── models/           # Mongoose User and Thread schemas
│   ├── routes/           # Auth, chat, and realtime routes
│   ├── test/             # OpenAI and realtime route tests
│   ├── utils/            # OpenRouter chat integration
│   ├── .env.example
│   ├── package.json
│   └── server.js         # Express app and database startup
└── frontend/
    ├── public/           # Browser audio worklet and static assets
    ├── src/
    │   ├── assets/       # Images
    │   ├── App.jsx       # Authentication and app state
    │   ├── Auth.jsx      # Login and registration
    │   ├── Sidebar.jsx   # Chat history and thread actions
    │   ├── ChatWindow.jsx  # Model, voice, and message controls
    │   ├── Chat.jsx      # Markdown chat rendering
    │   └── *.css         # Component styles
    ├── vite.config.js
    └── package.json
```

## Database Models

### User

| Field | Type | Purpose |
|---|---|---|
| `email` | String | Unique, normalized login identifier |
| `passwordHash` | String | bcrypt password hash; excluded from normal queries |
| `createdAt` | Date | Account creation time |

### Thread

| Field | Type | Purpose |
|---|---|---|
| `userId` | ObjectId | References the owning User |
| `threadId` | String | Unique chat identifier |
| `title` | String | Chat title |
| `messages` | Array | Ordered user and assistant messages |
| `createdAt` | Date | Thread creation time |
| `updatedAt` | Date | Most recent thread update |

Each message contains a `role` (`user` or `assistant`), `content`, optional `reasoning_details`, and `timestamp`.

## API Routes

| Method | Route | Authentication | Purpose |
|---|---|---|---|
| `GET` | `/` | No | Backend status |
| `GET` | `/health` | No | Backend and database status |
| `POST` | `/api/auth/register` | No | Create an account |
| `POST` | `/api/auth/login` | No | Log in |
| `GET` | `/api/auth/me` | Bearer token | Get the current user |
| `GET` | `/api/models` | Bearer token | List available AI models |
| `GET` | `/api/thread` | Bearer token | List the user's threads |
| `GET` | `/api/thread/:threadId` | Bearer token | Get one thread's messages |
| `PATCH` | `/api/thread/:threadId` | Bearer token | Rename a thread |
| `DELETE` | `/api/thread/:threadId` | Bearer token | Delete a thread |
| `POST` | `/api/chat` | Bearer token | Send a message; supports normal or streamed responses |
| `POST` | `/api/audio/realtime-session` | Bearer token | Create a short-lived realtime ticket |
| `WebSocket` | `/api/audio/realtime?ticket=...` | Ticket | Relay realtime PCM audio and transcripts |

## Authentication and Security

- Passwords are hashed with bcrypt at cost 12.
- JWTs use HS256 and expire after seven days.
- Protected API routes require `Authorization: Bearer <token>`.
- Protected database queries are scoped by the authenticated user's ID.
- Registration validates email format and password limits.
- JWT startup validation requires a secret of at least 32 characters.
- Realtime sessions use a random ticket with a 30-second lifetime.
- Realtime voice sessions are limited to three minutes.
- API keys and database credentials are read from environment variables.
- TODO: Define an explicit CORS origin allowlist and production HTTPS cookie/token storage policy.
- TODO: Document or add rate limiting for authentication and chat routes.

## Setup

### Prerequisites

- Node.js and npm
- A running MongoDB instance
- An OpenRouter API key

### 1. Clone and install

```bash
git clone https://github.com/Ankit522coder/Full-Stack-SigmaGPT-AI-platform.git
cd Full-Stack-SigmaGPT-AI-platform

cd Backend
npm ci

cd ../frontend
npm ci
```

### 2. Configure the backend

Create `Backend/.env` from `Backend/.env.example`:

```env
PORT=8080
MONGODB_URI=mongodb://127.0.0.1:27017/sigmagpt
JWT_SECRET=
OPENROUTER_API_KEY=
OPENROUTER_MODEL=prime-intellect/intellect-4:free
OPENROUTER_STT_MODEL=inworld/inworld-stt-1.5-realtime:free
```

Generate a local JWT secret:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Backend variables:

- `PORT` - Backend listening port
- `MONGODB_URI` - MongoDB connection string
- `JWT_SECRET` - JWT signing secret; at least 32 characters
- `OPENROUTER_API_KEY` - OpenRouter API key
- `OPENROUTER_MODEL` - Optional default chat model
- `OPENROUTER_STT_MODEL` - Optional realtime speech-to-text model

Frontend variable:

- `VITE_API_URL` - Backend base URL; defaults to `http://localhost:8080`

TODO: Add a frontend `.env.example` file so this variable is discoverable in the repository.

### 3. Run locally

Terminal 1:

```bash
cd Backend
npm run dev
```

Terminal 2:

```bash
cd frontend
npm run dev
```

Open the Vite URL shown in the terminal. The backend health endpoint is `http://localhost:8080/health`.

### 4. Build and test

```bash
cd frontend
npm run build
npm run lint

cd ../Backend
npm test
```

## Screenshots

> Replace these placeholders with images from the running application.

- **Login:** `![Login screen](screenshots/login.png)`
- **Chat interface:** `![Chat interface](screenshots/chat.png)`
- **Chat history:** `![Chat history](screenshots/history.png)`
- **Voice transcription:** `![Voice transcription](screenshots/voice.png)`
- **Light theme:** `![Light theme](screenshots/light-theme.png)`

TODO: Capture and add screenshots to a `screenshots/` directory.

## Challenges Solved

- Connected a React streaming interface to server-sent OpenRouter response events.
- Preserved assistant `reasoning_details` with streamed and saved messages.
- Protected threads and chat operations with JWT authentication and user-scoped database queries.
- Added a realtime WebSocket relay with ticket validation, audio limits, session timeout, and cleanup.
- Processed browser microphone audio with an AudioWorklet and 16 kHz PCM16 chunks.
- Added responsive chat history grouping and thread rename/delete controls.

## Future Scope

- TODO: Implement working Settings and Upgrade Plan account menus.
- TODO: Add automated end-to-end tests for authentication and chat flows.
- TODO: Add deployment configuration for the frontend and backend.
- TODO: Add message-level copy, edit, export, or search actions if desired.
- TODO: Improve responsive and accessibility testing across browsers.

## Author

**Ankit Nain**

- GitHub: [Ankit522coder](https://github.com/Ankit522coder)
- LinkedIn: [https://www.linkedin.com/feed/foryou/]
- Email: [sagarnain18131421@gmail.com]
