# CODM Wheel of Fortune

A small website for room matches. One person creates a room, friends open the link, and everyone sees the same wheel.
There is nothing to install with npm. The only thing it needs is Node.js 18 or newer, which free hosts already have.

## Put it online for free (nothing to install on your PC)

You need a free GitHub account and a free Render account.

1. On github.com, create a new repository. Choose "uploading an existing file", drag in **all the files from this folder**, and commit.
2. On render.com, choose **New > Web Service** and connect that repository.
3. Use these settings:
   - Language: **Node**
   - Build command: `npm install` (it finishes at once, there are no packages)
   - Start command: `node server.js`
   - Instance type: **Free**
4. Press deploy. Your address looks like `https://your-name.onrender.com`.

On the free plan the site goes to sleep after 15 minutes with no visitors, and the first visit after that takes about a minute.
Sessions are lost when it sleeps or restarts. It stays awake while someone has a room open.

## Run it on your own PC (same Wi-Fi)

1. Install Node.js from nodejs.org. Or, on Windows, skip the install: download only `node.exe` from
   https://nodejs.org/dist/latest-v22.x/win-x64/ and put it in this folder.
2. Double-click `start-windows.bat`. On Mac or Linux, run `node server.js`.
3. Create a room and press "Copy invite link". Friends on the same Wi-Fi can open it.
   If Windows asks about the firewall, allow private networks.

Keep the black window open while you play.

## Change the weapons

Open `weapons.xlsx`. Row 1 has the gun types, with the gun names underneath. New columns become new types.

- For good: save the file here (or upload the new one to GitHub). New sessions use it.
- For one session: the host can load a sheet on the Weapons page.

## Add a game mode

Open `modes.js` and add a block. The steps are `type`, `gun-each` and `gun-all`, in any order that makes sense.
For example, `['type', 'gun-all']` spins for a type, then gives everyone the same gun of that type.

## Good to know

- Sessions live in memory, with a temporary copy so a restart on your own PC does not lose them. They are deleted 12 hours after the last visit.
- Anyone with the link or the 5-letter code can join a room. There are no accounts.
- If the host leaves, another player can press "Become host".
- Words and languages are in `text.js`, colours at the top of `style.css`.

This is a fan-made tool. It is not affiliated with or endorsed by Activision.
