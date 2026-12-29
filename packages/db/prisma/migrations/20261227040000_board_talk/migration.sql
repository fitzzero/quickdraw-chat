-- What people and agents say to each other at a board, in threads beside the drawing, and
-- what each thread points at (apps/api/src/services/board/talk.ts). It only adds tables.
-- CreateTable
CREATE TABLE "board_threads" (
    "id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_agent" BOOLEAN NOT NULL DEFAULT false,
    "agent" TEXT,
    "agent_name" TEXT,
    "given" TIMESTAMP(3),
    "heard" TIMESTAMP(3),
    "is_done" BOOLEAN NOT NULL DEFAULT false,
    "count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "board_threads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board_words" (
    "id" TEXT NOT NULL,
    "thread_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_agent" BOOLEAN NOT NULL DEFAULT false,
    "page" TEXT,
    "says" TEXT NOT NULL,
    "pins" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "asks" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "board_words_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board_pins" (
    "id" TEXT NOT NULL,
    "thread_id" TEXT NOT NULL,
    "n" INTEGER NOT NULL,
    "on" TEXT,

    CONSTRAINT "board_pins_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "board_threads_board_id_updated_at_idx" ON "board_threads"("board_id", "updated_at");

-- CreateIndex
CREATE INDEX "board_threads_user_id_idx" ON "board_threads"("user_id");

-- CreateIndex
CREATE INDEX "board_words_thread_id_created_at_idx" ON "board_words"("thread_id", "created_at");

-- CreateIndex
CREATE INDEX "board_words_user_id_idx" ON "board_words"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "board_pins_thread_id_n_key" ON "board_pins"("thread_id", "n");

-- AddForeignKey
ALTER TABLE "board_threads" ADD CONSTRAINT "board_threads_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_threads" ADD CONSTRAINT "board_threads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_words" ADD CONSTRAINT "board_words_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "board_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_words" ADD CONSTRAINT "board_words_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_pins" ADD CONSTRAINT "board_pins_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "board_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
