const express = require('express');
const cors = require('cors');
const util = require('minecraft-server-util');
const NodeCache = require('node-cache');

const app = express();
const cache = new NodeCache({ stdTTL: 30 }); // 30秒キャッシュ

// 外部サイトからのアクセスをすべて許可（特定ドメインに絞る場合は origin を指定）
app.use(cors());

const TARGET_HOST = 'zonsurvival.ddns.net';
const TARGET_PORT = 25565; // Java版のデフォルトポート（別ポートなら変更してください）

app.get('/api/status', async (req, res) => {
    const cacheKey = `java:${TARGET_HOST}:${TARGET_PORT}`;
    
    const cachedData = cache.get(cacheKey);
    if (cachedData) {
        return res.json({ cached: true, ...cachedData });
    }

    try {
        // Java版サーバーのステータスを取得（SRVレコード解決も自動実行）
        const result = await util.status(TARGET_HOST, TARGET_PORT, {
            timeout: 5000,
            enableSRV: true
        });

        const responseData = {
            online: true,
            host: TARGET_HOST,
            port: TARGET_PORT,
            motd: result.motd.clean,
            version: result.version.name,
            protocol: result.version.protocol,
            players: {
                online: result.players.online,
                max: result.players.max,
                // サーバー側が許可していればオンラインプレイヤー名とUUIDの配列が入る
                list: result.players.sample || []
            },
            favicon: result.favicon || null, // Base64形式のサーバーアイコン画像
            latency: result.roundTripLatency, // 応答速度(ms)
            updatedAt: new Date().toISOString()
        };

        cache.set(cacheKey, responseData);
        res.json({ cached: false, ...responseData });

    } catch (error) {
        res.status(200).json({
            online: false,
            host: TARGET_HOST,
            port: TARGET_PORT,
            error: 'サーバーがオフラインか、Java版ポートに接続できません',
            updatedAt: new Date().toISOString()
        });
    }
});

// Renderは環境変数 PORT を自動で割り当てるため必ず process.env.PORT を使用
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
