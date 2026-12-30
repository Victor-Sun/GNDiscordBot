const { startRankTags } = require('../helpers/rankTags');

module.exports = {
    name: 'ready',
    once: true,
    execute(client) {
        startRankTags(client);
    },
};
