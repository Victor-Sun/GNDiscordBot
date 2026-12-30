const RankTags = require('../models/RankTags');
const { canSeeMembers, syncGuild } = require('../helpers/rankTags');

module.exports = {
    name: 'roleDelete',
    async execute(role) {
        try {
            const { affectedRows } = await RankTags.deleteOne({ guildId: role.guild.id, roleId: role.id });
            if (affectedRows && canSeeMembers(role.client)) await syncGuild(role.guild);
        } catch (err) {
            console.error(`Failed to remove the rank tag of the deleted role ${role.name}:`, err);
        }
    },
};
