# GTM AI Sales Agent

**Preferred Stack:** Python & FastAPI · React

An autonomous AI-powered sales agent that guides prospects through the full GTM journey — from discovery and qualification to board generation — without requiring a human sales rep.

---

## Prerequisites

Before getting started, make sure you have the following installed:

- **Python 3.9+**
- **Node.js** (LTS recommended)

---

## Installation & Environment Setup

### Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### Frontend

```bash
cd ../frontend
npm install
```

### API Key Configuration

Create a `.env` file inside the `/backend` folder and add the following keys:

```env
ANTHROPIC_API_KEY=your_anthropic_api_key_here
MONDAY_API_KEY=your_monday_api_key_here
MONDAY_WORKSPACE_ID=your_monday_workspace_id_here
MONDAY_ACCOUNT_SLUG=your_monday_account_slug_here
```

> **Note:** The application will not start correctly without these keys. Make sure all three values are populated before running.

---

## Running the Application

Open two terminal windows and run each server separately.

### 1. Start the Backend

```bash
cd backend
uvicorn main:app --reload
```

The backend will be available at **http://localhost:8000**

### 2. Start the Frontend

```bash
cd frontend
npm start
```

The frontend will be available at **http://localhost:3000**

Once both servers are running, open your browser and navigate to `http://localhost:3000` to interact with the agent.

---

## Core Features

| Feature | Description |
|---|---|
| **Dynamic Discovery** | Noa conducts a natural, conversational qualification flow to capture key prospect details such as industry, team size, and primary use case |
| **Auto-Board Generation** | Based on the prospect's input, Noa automatically creates a tailored monday.com workspace board via the Monday API |
| **AI Refinement Loop** | Noa iteratively refines the generated board through follow-up questions, ensuring the workspace matches the prospect's real needs |
| **CRM Discovery Summary (PDF)** | At the end of the session, a structured PDF summary of the prospect's profile and discovery findings is automatically generated |
