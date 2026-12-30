const { GatewayIntentBits, PermissionFlagsBits } = require('discord.js');
const RankTags = require('../models/RankTags');
const TaggedNicknames = require('../models/TaggedNicknames');

const MAX_NICKNAME_LENGTH = 32;
// Leaves at least 10 characters for the member's own name
const MAX_ROLE_NAME_LENGTH = 20;
const SYNC_INTERVAL = 60 * 60 * 1000;

const formatTag = (tag) => `【${tag}】`;

// Removes our own brackets and extra spaces
const cleanTag = (tag) => tag.replace(/[【】]/g, '').replace(/\s+/g, ' ').trim();

const canSeeMembers = (client) => client.options.intents.has(GatewayIntentBits.GuildMembers);

const canRename = (member) =>
    member.manageable && member.guild.members.me.permissions.has(PermissionFlagsBits.ManageNicknames);

// Cuts by whole characters, so an emoji is never split in half
function cutToLength(text, maxLength) {
    let result = '';
    for (const { segment } of new Intl.Segmenter().segment(text)) {
        if (result.length + segment.length > maxLength) break;
        result += segment;
    }
    return result.trimEnd();
}

// The server's tags, highest role first. A role saved without a tag uses its current name.
async function getTags(guild) {
    const roles = guild.roles.cache;
    return (await RankTags.find({ guildId: guild.id }))
        .filter(({ roleId }) => roles.has(roleId))
        .sort((a, b) => roles.get(b.roleId).comparePositionTo(roles.get(a.roleId)))
        .map(({ roleId, tag }) => {
            const { name } = roles.get(roleId);
            return { roleId, tag: tag || cutToLength(cleanTag(name) || name, MAX_ROLE_NAME_LENGTH) };
        });
}

function stripTags(nickname, tags) {
    let name = nickname.trim();
    let found;
    while ((found = tags.find(({ tag }) => name.startsWith(formatTag(tag))))) {
        name = name.slice(formatTag(found.tag).length).trim();
    }
    return name;
}

// The tag of the member's highest role that has one
function findTag(member, tags) {
    return tags.find(({ roleId }) => member.roles.cache.has(roleId));
}

// The nickname the member would have without the bot, or null for none
function getOriginalNickname(member, tags, saved) {
    if (!member.nickname) return null;
    if (saved && member.nickname === saved.taggedNickname) return saved.originalNickname;
    const name = stripTags(member.nickname, tags);
    return name && name !== member.user.displayName ? name : null;
}

// The last rename per member: what the bot asked for and what Discord made of it.
// If Discord changes a nickname, asking again would only repeat that forever.
const lastRenames = new Map();

async function updateNickname(member) {
    const ids = { guildId: member.guild.id, userId: member.id };
    const key = `${ids.guildId}/${ids.userId}`;
    const tags = await getTags(member.guild);
    const saved = await TaggedNicknames.findOne(ids);

    const tag = findTag(member, tags);
    const original = getOriginalNickname(member, tags, saved);

    let wanted = original;
    if (tag) {
        const prefix = formatTag(tag.tag);
        wanted = prefix + cutToLength(original ?? member.user.displayName, MAX_NICKNAME_LENGTH - prefix.length);
    }

    const last = lastRenames.get(key);
    const upToDate = member.nickname === wanted || (last && last.wanted === wanted && last.result === member.nickname);

    if (!upToDate) {
        if (!canRename(member)) return false;
        // Save the original before renaming, so it can't get lost if the bot stops in between
        if (tag) await saveNickname(ids, saved, original, wanted);
        const { nickname } = await member.setNickname(wanted, tag ? 'Rank tag' : 'Rank tag removed');
        lastRenames.set(key, { wanted, result: nickname });
        if (tag && nickname && nickname !== wanted) await TaggedNicknames.updateOne(ids, { taggedNickname: nickname });
    }

    if (!tag && saved) await TaggedNicknames.deleteOne(ids);
    return true;
}

async function saveNickname(ids, saved, originalNickname, taggedNickname) {
    if (saved) {
        await TaggedNicknames.updateOne(ids, { originalNickname, taggedNickname });
    } else {
        await TaggedNicknames.insertMany({ ...ids, originalNickname, taggedNickname });
    }
}

const queues = new Map();

// Adds or removes the member's tag. Resolves to false if the bot couldn't rename them.
// Updates for the same member run one after another, so they don't work with outdated data.
function syncMember(member) {
    const key = `${member.guild.id}/${member.id}`;
    const update = (queues.get(key) ?? Promise.resolve())
        // The member may have changed while waiting
        .then(() => updateNickname(member.guild.members.cache.get(member.id) ?? member))
        .catch((err) => {
            console.error(`Failed to update the rank tag of ${member.user.tag}:`, err);
            return false;
        })
        .finally(() => {
            if (queues.get(key) === update) queues.delete(key);
        });
    queues.set(key, update);
    return update;
}

// Updates everyone in the server. Resolves to the members the bot couldn't rename.
async function syncGuild(guild) {
    const tags = await getTags(guild);
    const saved = await TaggedNicknames.find({ guildId: guild.id });
    if (!tags.length && !saved.length) return [];

    const savedIds = new Set(saved.map(({ userId }) => userId));
    const members = await guild.members.fetch();
    const failed = [];
    for (const member of members.values()) {
        if (member.id === guild.client.user.id) continue;
        const hasTag = member.nickname && stripTags(member.nickname, tags) !== member.nickname;
        if (!findTag(member, tags) && !savedIds.has(member.id) && !hasTag) continue;
        if (!await syncMember(member)) failed.push(member);
    }
    return failed;
}

async function syncAllGuilds(client) {
    for (const guild of client.guilds.cache.values()) {
        try {
            // Also needed to get events: discord.js only reports changes of members it already knows
            await guild.members.fetch();
            await syncGuild(guild);
        } catch (err) {
            console.error(`Failed to update the rank tags in ${guild.name}:`, err);
        }
    }
}

function startRankTags(client) {
    if (!canSeeMembers(client)) return;
    syncAllGuilds(client);
    setInterval(() => syncAllGuilds(client), SYNC_INTERVAL);
}

module.exports = { canSeeMembers, cleanTag, formatTag, getTags, startRankTags, syncGuild, syncMember };
