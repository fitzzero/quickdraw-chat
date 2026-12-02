-- A user's messages: a delete of the user (the admin screens) reads and
-- removes them through the tracked client (apps/api/src/services/user/delete.ts),
-- and the cascade of the user's row would find them too, each without
-- reading every message.
-- CreateIndex
CREATE INDEX "messages_user_id_idx" ON "messages"("user_id");
