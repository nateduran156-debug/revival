# Revival verification bot

Node 20+, PostgreSQL, Discord.js. Staff-managed Roblox linking; no ownership challenge or game-session tracking.

## Railway
Deploy this repository as a Node service and add a PostgreSQL service. Set these variables on the bot service:

- DISCORD_TOKEN: bot token (secret; never commit it)
- DATABASE_URL: PostgreSQL connection URL (use Railway reference variable)
- ROBLOX_GROUP_ID: target Roblox group ID
- STAFF_ROLE_ID: optional Discord staff role ID (Manage Server permission also grants access)
- VERIFIED_ROLE_ID: Discord role to assign on /verify
- TICKET_CATEGORY_ID: optional ticket category ID

Invite the bot with bot and applications.commands scopes, and permissions to manage channels, manage roles, view channels, send messages, read message history, and embed links. Put its role above the verified role. Start command: npm start.

Use /ticketpanel in a server channel. Members open private tickets; staff use /link user:... roblox:... to associate an account. This is a staff assertion, not proof of ownership. /profile and /check display a generated profile image and publicly visible Roblox groups with clickable links. Group results are paginated. Roblox API availability and visibility may limit results.

The startup uploader creates missing application emojis and reuses existing ones. Application emoji access requires a bot application token. The initial implementation stores the emoji mapping in memory; use it when extending message layouts. Profile images are generated locally with sharp. Database tables are created on startup.

Commands: /ticketpanel, /link, /unlink, /profile, /check, /rankcheck, /group, /members, /ticket close|reopen|add|remove, /blacklist add|remove|list|check, /verify, /unverify, /staff, /history. All slash commands are staff-only. No /help or logo configuration commands.

This is an initial implementation; test in a private server before production. No live game tracking.
