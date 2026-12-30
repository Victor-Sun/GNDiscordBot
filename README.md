# GNDiscordBot

Simple Discord bot that integrates various utilities, moderation helpers, and a few fun commands.

## Slash Commands

### General
- `/ping` – Simple connectivity test. Replies with **Pong!**.
- `/echo <message>` – Echoes the provided message.
- `/test` – Internal test command.

### Voice / Moderation
- `/aid <user>` – Adds a user to the **ignore disconnect** list so they are not auto-disconnected.
- `/disconnectuser <user>` – Disconnects a user from voice for 1 minute and tracks them in the disconnect list.
- `/removedisconnectuser <user>` – Removes a user from the disconnect list.
- `/disconnectall` – Disconnects all users in all voice channels on the server.
- `/disconnectchannel <channel>` – Disconnects all users in a specific voice channel.
- `/randomdc` – Disconnects one random person in your voice channel, possibly you. Posts a spinning roulette wheel of everyone who could be picked, then disconnects whoever it lands on.
- `/randomdcall` – Disconnects one random person from any voice channel on the server, with the same wheel.
- `/randomdcchannel <channel>` – Disconnects one random person in a specific voice channel, with the same wheel.
- `/spammove <user> <amount>` – Randomly moves a single user between voice channels multiple times.
- `/spammoveall <amount>` – Randomly moves all connected users between voice channels multiple times.
- `/spammovechannel <channel> <amount>` – Randomly moves all users in a specific voice channel multiple times.
- `/spammoveslow <user> <amount>` – Like `/spammove`, but spaces the moves out evenly using the rate limit Discord sends back (about one per second, max 10 moves).

### Music
- `/play <song>` – Plays a song from YouTube in your voice channel. Takes a link or words to search for. If something is already playing, the song is added to the queue. Shows a loading bar until the song starts.
- `/skip` – Skips the current song.
- `/volume <percent>` – Changes the volume for everyone, from 0 to 100. It starts at 30 and goes back to that when the bot restarts.
- `/stop` – Stops the music, clears the queue and leaves the voice channel.

While a song plays, the bot shows a "Now playing" message with the next songs and buttons to pause or resume, skip, stop and change the volume. The buttons and commands only work for people in the bot's voice channel.

The bot leaves by itself when the queue is finished or everyone has left the channel.

Music needs Node 22.12 or newer, and the bot needs the Connect and Speak permissions. The bot downloads the latest [yt-dlp](https://github.com/yt-dlp/yt-dlp) into `bin/` when it starts and checks for a newer version once a day. ffmpeg comes with `npm install`.

#### YouTube cookies
YouTube often blocks servers and asks them to "confirm you're not a bot". The way around it is to give the bot the cookies of a signed-in YouTube account, in a file called `youtube-cookies.txt` in the bot's folder.

While the bot runs, it renews the cookies every 10 minutes, like an open YouTube page does. For that to work, the login must not be used anywhere else: not in a browser, and not by a second copy of the bot. Whoever renews it first makes the other copy stop working.

YouTube can still end the login, for example if the bot is off for a while. **When `/play` says "YouTube is blocking the bot's server", renew them** by following all the steps below again. The first setup works the same way.

Before the first time:
- Create a spare Google account. YouTube can ban accounts used this way, so don't use your own.
- Install Firefox and the ["Get cookies.txt LOCALLY" extension](https://addons.mozilla.org/firefox/addon/get-cookies-txt-locally), and allow the extension in private windows. Don't export from Chrome, Edge or Brave: they can tie the login to your computer, and then the bot can't renew it.

To add or renew the cookies:
1. Open a new private window in Firefox and sign in to YouTube with the spare account.
2. In the same tab, open `https://www.youtube.com/robots.txt`. Keep it as the only tab.
3. Click the extension and export the cookies in Netscape format. Save the file as `youtube-cookies.txt`.
4. Close the private window right away, **without signing out**. Signing out, or leaving YouTube open there, makes the cookies stop working.
5. Copy the file to the bot's folder on the server, replacing the old one. From the folder you saved it in, run:
   ```bash
   scp youtube-cookies.txt <user>@<server>:<bot folder>/
   ```
   If the bot runs on your own computer, just move the file into the bot's folder.
6. Try `/play`. The bot reads the file for every song, so it doesn't need a restart.
7. Delete the copy on your computer if the bot runs on the server.

To check that renewing works, wait about 25 minutes and look for lines starting with "YouTube cookies:" in the bot's log (`pm2 logs 0 --nostream --lines 200 | grep "YouTube cookies:"`). The last one should say "renewed, and will be every 10 minutes". If it says "YouTube sent no new login", export again from Firefox.

If `/play` still fails:
- **"YouTube is blocking the bot's server"** – Check that the file is in the bot's folder with exactly that name, then export again from a new private window. If that doesn't help, sign in to the spare account in a browser and check that YouTube hasn't restricted it.
- **"does not look like a Netscape format cookies file"** – Export again and pick the Netscape format.

Treat the file like a password: anyone who has it can use the account. Don't share or commit it. Git ignores `youtube-cookies.txt`.

### Bot Settings & Permissions
- `/setcommandsetting <command> <enabled>` – Enables or disables specific bot commands (uses the `BotSettings` table).
- `/setbotpermission <permissionname> <user> <permissionbool>` – Grants or revokes bot permissions for a user.
- `/setdefaultchannel <channelname>` – Sets the default text channel used by the bot for the current server.

### Rank Tags
- `/ranktag add <role> [tag]` – Shows a tag in front of the nickname of everyone with that role, like `【VIP】Victor`. Leave the tag out to use the role's name. Run it again for the same role to change its tag.
- `/ranktag remove <role>` – Stops showing a role's tag and gives its members their old nicknames back.
- `/ranktag list` – Shows which roles have a tag.

Only people with the `editRankTags` or `editPerms` bot permission can add or remove tags (see `/setbotpermission`).

Tags can be up to 12 characters, and normal emoji work. A role's name is cut to 20 characters, and the tag changes when the role is renamed. Someone with several tagged roles gets the tag of the highest one. If a member changes their nickname, the bot puts the tag back in front of the new one. People who type a tag they don't have the role for lose it again. The bot also checks everyone when it starts and once an hour, to catch changes it missed. Discord allows 32 characters in a nickname, so a long name is cut to fit the tag.

Setup:
1. In the [Discord Developer Portal](https://discord.com/developers/applications), open the bot's application, go to **Bot** and turn on **Server Members Intent**. Then restart the bot. Without it everything else works, but rank tags don't.
2. Give the bot's role the **Manage Nicknames** permission.
3. In **Server Settings > Roles**, drag the bot's role above every role that gets a tag. Discord doesn't let a bot rename people whose highest role is above its own, and never the server owner.

### Word Replies / TTS
- `/addbotreply <word> <reply>` – Adds a word + reply pair to the database. When the word appears, the bot can reply via TTS.
- `/editbotreply <word> <reply>` – Edits the reply associated with an existing word.
- `/deletebotreply <word>` – Removes a word + reply pair from the database.

### WoW / Blacklist
- `/addblacklist <raiderio>` – Adds a World of Warcraft character to the M+ blacklist using a Raider.IO URL.
- `/getblacklist` – Shows a formatted list of all characters in the M+ blacklist.
- `/wowtoken` – Displays the current WoW Token price in gold.

### Put.io Integration
- `/addtoputio <magnetlink>` – Adds a torrent magnet link to your Put.io account.

### AI
- `/roast <user> [topic]` – Writes an AI roast of a user. Picks a random topic if you leave it out. Needs `OPENAI_API_KEY`.

### Games
- `/rollphasmo` – Starts a Phasmophobia roulette that rolls random items using interactive buttons.

## Notes
- Most commands are implemented as Discord slash commands using `@discordjs/builders`.
- Some commands require specific bot permissions (managed via `/setbotpermission`).

## Deployment
Every push to `main` runs `.github/workflows/deploy.yml`, which connects to the server over SSH, pulls `main`, installs packages and restarts the bot with pm2. You can also start it by hand from the repo's **Actions** tab. The bot's folder and pm2 id are set at the top of the workflow file.

It needs these repository secrets (**Settings > Secrets and variables > Actions**):
- `SSH_HOST` – Server address.
- `SSH_USER` – User that runs the bot in pm2.
- `SSH_PRIVATE_KEY` – Private half of an SSH key used only for deploys.
- `SSH_HOST_KEY` – Server's public host key, e.g. the contents of `/etc/ssh/ssh_host_ed25519_key.pub`.
- `SSH_PORT` – Only if the server doesn't use port 22.
