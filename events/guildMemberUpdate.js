const { syncMember } = require('../helpers/rankTags');

// Someone changed their nickname, or got or lost a role
module.exports = {
    name: 'guildMemberUpdate',
    async execute(oldMember, newMember) {
        if (newMember.id === newMember.client.user.id) return;
        await syncMember(newMember);
    },
};
