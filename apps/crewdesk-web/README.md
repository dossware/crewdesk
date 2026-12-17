# Crewdesk web workspace

Browser pages for teammates, tasks and channels. The pages use the crewdesk API.

## Start

Start the API, then start this app:

```bash
bun run crewdesk:start
bun run crewdesk:web
```

Open `http://127.0.0.1:5179`.

Leave **Server address** empty. The page then calls the API through this same address. When the API has `API_TOKEN`, paste that token and choose **Open workspace**.

## What you can do

- Add a teammate, then give that teammate a task.
- Send a message to a teammate.
- Pause or resume that teammate's queue.
- Create a channel, send a message, and ask for work.
