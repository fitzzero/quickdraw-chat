-- What each person has chosen on the page with every input, one row for each
-- (apps/api/src/services/inputs). It goes with the person.
-- CreateTable
CREATE TABLE "inputs" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Ada Moss',
    "description" TEXT NOT NULL DEFAULT '',
    "email" TEXT,
    "seats" INTEGER NOT NULL DEFAULT 2,
    "is_packed" BOOLEAN NOT NULL DEFAULT false,
    "size" TEXT,
    "start_date" TEXT,
    "end_date" TEXT,
    "has_read" BOOLEAN NOT NULL DEFAULT false,
    "extras" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "day" TEXT,
    "time" TEXT,
    "color" TEXT,
    "city" TEXT,
    "rating_value" INTEGER,
    "scale" INTEGER,
    "loud" INTEGER NOT NULL DEFAULT 30,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inputs_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "inputs" ADD CONSTRAINT "inputs_id_fkey" FOREIGN KEY ("id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
