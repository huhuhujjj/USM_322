# Mutiara Connect: Project Introduction

Mutiara Connect is a coursework prototype for USM CMT322 Web Engineering & Technologies. It uses the Penang LRT Mutiara Line as a scenario for sharing construction information and collecting community feedback.

All notices, dates, locations, coordinates and feedback records are simulated.

## Features

The Community User role covers residents, businesses, commuters and pedestrians. Community users can search construction notices by keyword or corridor, filter them by status or affected date, follow work updates and view traffic impacts on a map or list. The date filter includes the schedule's start and end days and uses the actual completion date for completed works when available. They can submit feedback and track responses through Submitted, Under Review, In Progress and Resolved statuses.

Feedback records are shared demo records stored in the current browser. The list includes sample tickets and locally submitted tickets across demo role switches. It is not a private list belonging to one user, and it is not synchronized across browsers or devices.

Contractors can enter work details, attach PDF report metadata, submit declarations for review and request schedule changes for their organisation's works. Authorities can approve or reject these submissions, reply to feedback and review recorded actions.

The selected role controls the available screens and actions. The prototype does not include sign-in or a backend. Data stays in the current browser through localStorage.

PDF contents are not uploaded or analysed. The review screen shows a simulated summary using the submitted work details and file metadata.

## Running the app

Run the following command from the project directory, then open http://127.0.0.1:8090/index.html:

```sh
python -m http.server 8090 --bind 127.0.0.1
```
