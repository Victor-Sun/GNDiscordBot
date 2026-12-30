const RankTags = require('../models/RankTags');
const { canSeeMembers, syncGuild } = require('../helpers/rankTags');

// A role without its own tag text shows its name, so renaming it changes the tag
module.exports = {
    name: 'roleUpdate',
    async execute(oldRole, newRole) {
        if (oldRole.name === newRole.name || !canSeeMembers(newRole.client)) return;
        try {
            const rankTag = await RankTags.findOne({ guildId: newRole.guild.id, roleId: newRole.id });
            if (rankTag && !rankTag.tag) await syncGuild(newRole.guild);
        } catch (err) {
            console.error(`Failed to update the rank tag of the renamed role ${newRole.name}:`, err);
        }
    },
};
