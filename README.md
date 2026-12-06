# StudyNotion-EdTech
A Full Stack MERN Based Web Project

StudyNotion is a full-stack MERN EdTech platform where users can browse courses, purchase them, access dashboards, manage their learning progress, and interact with a clean and structured UI. The project includes a complete authentication system, course management, payments, and a production-ready backend.

## Overview

StudyNotion is designed to provide a simple and effective learning experience. Users can sign up, log in, explore courses, watch content, and manage their profile. The platform also includes admin and instructor-focused functionality such as course creation, section management, and content upload.

## Features

- User registration and login
- JWT-based authentication
- Course browsing page
- Course details page
- Course purchase using Razorpay
- User dashboard with enrolled courses
- Instructor features for creating and managing courses
- Content management with sections and subsections
- Secure backend APIs
- Cloud media storage support
- Responsive frontend
- Centralized global state for user and course data

## Tech Stack

### Frontend
- React
- Redux / Context API
- Tailwind CSS
- React Router

### Backend
- Node.js
- Express.js
- MongoDB with Mongoose
- Razorpay for payments
- Cloudinary for media storage
- JWT authentication
- Bcrypt for password hashing

## Run the public lesson

Use Node.js 22.12 or newer. The public preview uses an original video, captions, and prepared questions. It needs no account, database, or AI key.

```bash
git clone https://github.com/sagarpjpt/StudyNotion-EdTech.git
cd StudyNotion-EdTech
npm ci --prefix frontend
npm run dev --prefix frontend
```

Open [the sample lesson](http://localhost:5173/demo/lesson). Pick a question, then click its citation to seek in the video. If you host the frontend as a static site, serve the SPA entry point for direct visits to `/demo/lesson`.

## Run the full platform

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`. Start MongoDB and fill the server credentials for the flows you want to test. The existing server initializes Razorpay during startup, so use Razorpay test credentials for local development. Configure Cloudinary for uploads and SMTP for email flows. Keep all private keys on the server.

```bash
npm ci --prefix backend
npm run dev --prefix backend
npm run dev --prefix frontend
```

`MONGODB_URL` supports a local or hosted MongoDB deployment. Existing deployments that use the separate MongoDB username, password, and database variables can keep those settings.

## Enable the live lesson tutor

Set `OPENAI_API_KEY` on the backend. The default is `gpt-4.1-mini`. In the course builder, edit a lesson and open **Manage tutor transcript**. Paste the reviewed transcript JSON and choose **Approve for tutor**. Use **Withdraw transcript** to stop serving it. Approval is bound to the lesson's current video URL, so replacing a recording automatically disables the old transcript until an instructor reviews and approves it again.

Operators can also import an approved file from the backend directory, including files too large for the course builder’s JSON request limit.

```bash
cd backend
node scripts/import-lesson-transcript.js <lesson-id> <reviewed-transcript.json>
```

A transcript is a JSON array of up to 300 entries, in increasing timestamp order. Each entry has an integer `startSeconds` and a `text` string with up to 1,800 characters. Split long sections into short passages. Re-import after replacing the recording. Use materials you have permission to send to an AI provider.

The tutor appears inside a published lesson for enrolled students when both the transcript and the provider key are present. The public preview stays keyless. Free-form questions and relevant excerpts go to the OpenAI Responses API with response storage disabled. The server resolves cited timestamps from the transcript and rejects unsupported references and altered quotes. Review answer quality on your own course before enabling the tutor in a pilot.

The starter budget limits are process-local. They cap model requests at 20 per student and 200 per hour across the process, with five at once. Use a shared quota and provider budget controls before scaling beyond one server.

## Checks

```bash
npm test --prefix backend
npm run build --prefix frontend
```

## API Endpoints

### Auth Routes
- POST /auth/signup
- POST /auth/login
- POST /auth/reset-password

### Course Routes
- GET /courses
- GET /courses/:id
- POST /courses/create
- POST /courses/add-section
- POST /courses/add-subsection

### Payment Routes
- POST /payments/capture
- POST /payments/verify

### Profile Routes
- GET /profile
- GET /profile/enrolled-courses

## Contributing

If you want to contribute:

1. Fork the repository  
2. Create a new branch  
3. Make your changes  
4. Submit a pull request  


