# CloudOps Desk

**A MERN-based Cloud Incident and Service Management Platform**

CloudOps Desk is a full-stack incident and service management application designed to help engineering teams monitor services, track incidents, manage operational issues, and maintain visibility into system health.

The platform provides role-based access for Administrators and Engineers, incident lifecycle management, service management, and a real-time operational dashboard powered by backend aggregation APIs.

## Key Features

### Authentication and Authorization
- User registration and login.
- JWT-based authentication using HTTP-only cookies.
- Password hashing using bcrypt.
- Role-based access control with Admin and Engineer roles.
- Protected frontend routes and backend API authorization.

### Incident Management
- Create, view, search, and filter incidents.
- Track incident severity: Low, Medium, High, and Critical.
- Manage incident status: Open, Investigating, and Resolved.
- Associate incidents with services.
- Assign incidents to engineers.
- Paginated incident listing.
- Role-based incident visibility and modification permissions.

### Service Management
- Create, view, update, and delete services.
- Track service operational status.
- Search and paginate services.
- Prevent deletion of services referenced by existing incidents.

### Operational Dashboard
- Total incident and service counts.
- Incident distribution by severity.
- Incident distribution by status.
- Recent incident activity.
- Role-aware dashboard metrics.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite |
| Routing | React Router |
| API communication | Axios |
| Backend | Node.js, Express.js |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| Authentication | JWT, bcrypt, HTTP-only cookies |
| Security | Helmet, CORS |
| Testing | Node.js test runner |

## Architecture

The application follows a client-server architecture.

```text
                React Frontend
                     |
                     | HTTP / Axios
                     |
                Express API
                     |
          Authentication Middleware
                     |
             Role Authorization
                     |
              Route Controllers
                     |
                  Mongoose
                     |
                MongoDB Atlas
```

### Request Flow

1. The user interacts with the React application.
2. Axios sends requests to the Express backend.
3. Authentication middleware validates the JWT session.
4. Role-based middleware checks access permissions.
5. Controllers execute business logic.
6. Mongoose interacts with MongoDB.
7. The backend returns JSON responses to the frontend.

## Role-Based Access Control

| Operation | Admin | Engineer |
|---|---|---|
| View dashboard | Yes | Yes |
| View services | Yes | Yes |
| Create services | Yes | No |
| Edit services | Yes | No |
| Delete services | Yes | No |
| View incidents | All permitted incidents | Own or assigned incidents |
| Create incidents | Yes | Yes |
| Update incidents | Yes | Permitted incidents and fields |
| Delete incidents | Yes | No |

Public registration creates Engineer

## Screenshots

## Screenshots

### Login Page
![Login](screenshots/login.png)

### Admin Dashboard
![Admin Dashboard](screenshots/overview.png)

### Incident Management
![Incidents](screenshots/incidents.png)

### Incident Details
![Incident Details](screenshots/incidents_details.png)

### Service Management
![Services](screenshots/service.png)

### Create Service
![Create Service](screenshots/create_services.png)

## Project Demo

**Working application walkthrough:**

[Watch CloudOps Desk Demo](screenshots/working%20of%20project.mp4)
