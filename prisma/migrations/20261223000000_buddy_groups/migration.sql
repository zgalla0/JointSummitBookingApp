-- CreateTable
CREATE TABLE "BuddyGroup" (
    "id" TEXT NOT NULL,
    "groupNumber" INTEGER NOT NULL,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BuddyGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BuddyGroupMember" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BuddyGroupMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BuddyGroupSendLog" (
    "id" TEXT NOT NULL,
    "sentBy" TEXT NOT NULL,
    "groupCount" INTEGER NOT NULL,
    "emailCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BuddyGroupSendLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BuddyGroup_groupNumber_idx" ON "BuddyGroup"("groupNumber");

-- CreateIndex
CREATE INDEX "BuddyGroupMember_groupId_idx" ON "BuddyGroupMember"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "BuddyGroupMember_bookingId_key" ON "BuddyGroupMember"("bookingId");

-- AddForeignKey
ALTER TABLE "BuddyGroupMember" ADD CONSTRAINT "BuddyGroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "BuddyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

