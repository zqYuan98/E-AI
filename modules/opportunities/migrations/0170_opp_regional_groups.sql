-- 片区专用机器人不接收全量盲投信息表。
ALTER TABLE opp_push_groups ADD COLUMN regional boolean NOT NULL DEFAULT false;
