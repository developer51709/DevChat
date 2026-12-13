# DevChat
> This is a simple chat application that I made

---

## Introduction
A lightweight, modern chat application built with TypeScript, Vite, Tailwind CSS, and a clean client/server architecture. DevChat is a flexible foundation for real-time messaging features, user accounts, and more.

This repository is structured for clarity, scalability, and ease of development — making it a great starting point for future enhancements.

---

## ✨ Features
Modern tech stack using TypeScript across the entire project

- **Client / Server / Shared** architecture for clean separation of concerns

- **Tailwind CSS** for rapid UI development

- **Modular database layer** with local JSON storage by default

- **Vite** for fast development and bundling

Designed to run on any Node.js environment

---

## 📁 Project Structure
```Code
DevChat/
│
├── client/          # Frontend application (Vite + TS + Tailwind)
├── server/          # Backend logic, API routes, database access
├── shared/          # Shared types, utilities, and logic
│
├── server/database/ # Database module: adapters, factory, notes
├── config/          # App settings: branding, database, server, features
│
├── package.json
├── tsconfig.json
├── tailwind.config.ts
├── vite.config.ts
│
├── design_guidelines.md
└── README.md
```

---

## 🚀 Getting Started

### Prerequisites

- Node.js  (v18+ recommended)

- npm or pnpm

### Installation

Clone the repository:
```bash
git clone https://github.com/developer51709/DevChat.git
cd DevChat
```

Install dependencies:

```bash
npm install
```

### Running the App

Start the development environment:

```bash
npm run dev
```

This will run both the client and server (depending on your setup) or start the Vite dev server for the frontend.

---

## 🧱 Tech Stack

| Layer |	Technology |
|-------|------------|
| Frontend | TypeScript, Vite, Tailwind CSS |
| Backend | TypeScript, Node.js|
| Database | Local JSON files (PostgreSQL, SQLite and MongoDB planned)|
| Shared | Type-safe models & utilities|

---

## 🛠️ Development Notes
The project is intentionally lightweight and modular.

Shared types help keep the client and server in sync.

Tailwind enables fast UI iteration.

Drizzle ORM provides a clean, type‑safe database layer.

---

## 📌 Roadmap / Todo
Planned improvements:

- [x] Message editing

- [x] Message deletion

- [x] Profile & account settings

- [x] Mobile friendly UI

- [ ] Account recovery options

- [x] Real-time messaging (WebSockets or similar)

- [ ] UI improvements and theming

- [ ] Better error handling and validation

- [x] Staff roles

- [ ] Staff only channels

- [ ] DM channels

- [x] SQLite database

- [ ] Moderation actions with logging

- [ ] A full admin management page

- [ ] File sharing
      
  - [ ] Virus/Malware detection
  
  - [ ] Inappropriate content filtering

- [ ] Voice channels and direct calls

  - [ ] Video streaming in voice calls and channels

---

## 🤝 Contributing
Contributions, ideas, and suggestions are welcome.
Feel free to open an issue or submit a pull request.

---

## 📄 License
This project currently has no license specified.
