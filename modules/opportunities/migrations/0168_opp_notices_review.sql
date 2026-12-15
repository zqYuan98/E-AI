-- 区分附件读不全和来源自身缺字段、清单需核对。
ALTER TABLE opp_notices ADD COLUMN needs_review boolean NOT NULL DEFAULT false;
