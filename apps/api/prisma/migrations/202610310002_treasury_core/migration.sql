-- CreateTable
CREATE TABLE "TreasuryPolicyVersion" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL,
    "arTrigger" TEXT NOT NULL,
    "apTrigger" TEXT NOT NULL,
    "confirmationStatus" TEXT NOT NULL DEFAULT 'UNCONFIRMED',
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE NOT NULL,

    CONSTRAINT "TreasuryPolicyVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TradeInvoice" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "side" TEXT NOT NULL,
    "customerId" TEXT,
    "supplierId" TEXT,
    "invoiceKey" TEXT NOT NULL,
    "businessDate" DATE NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "evidenceReference" TEXT NOT NULL,

    CONSTRAINT "TradeInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TradeCandidate" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "policyId" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "customerId" TEXT,
    "supplierId" TEXT,
    "receivableSourceId" TEXT,
    "payableSourceId" TEXT,
    "invoiceId" TEXT,
    "canonicalKey" TEXT NOT NULL,
    "businessDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "TradeCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receivable" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "candidateId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "originalId" TEXT,
    "amount" DECIMAL(20,2) NOT NULL,
    "dueDate" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "approvedById" TEXT,
    "accountingEventId" TEXT,

    CONSTRAINT "Receivable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payable" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "candidateId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "originalId" TEXT,
    "amount" DECIMAL(20,2) NOT NULL,
    "dueDate" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "approvedById" TEXT,
    "accountingEventId" TEXT,

    CONSTRAINT "Payable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TreasuryAccount" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "maskedReference" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CNY',
    "openingBalance" DECIMAL(20,2),
    "openingEvidence" TEXT NOT NULL,

    CONSTRAINT "TreasuryAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accountId" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "customerId" TEXT,
    "supplierId" TEXT,
    "amount" DECIMAL(20,2) NOT NULL,
    "businessDate" DATE NOT NULL,
    "expectedDate" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "refundItemId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "approvedById" TEXT,
    "executedById" TEXT,
    "executionReference" TEXT,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpenItem" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "polarity" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "customerId" TEXT,
    "supplierId" TEXT,
    "receivableId" TEXT,
    "payableId" TEXT,
    "paymentId" TEXT,
    "amount" DECIMAL(20,2) NOT NULL,
    "dueDate" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpenItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SettlementAllocation" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "debitItemId" TEXT NOT NULL,
    "creditItemId" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "reversalOfId" TEXT,
    "reason" TEXT NOT NULL,

    CONSTRAINT "SettlementAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentDimension" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "orderId" TEXT,
    "milestoneId" TEXT,
    "productVersionId" TEXT,
    "amount" DECIMAL(20,2) NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "PaymentDimension_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankStatement" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accountId" TEXT NOT NULL,
    "statementKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,

    CONSTRAINT "BankStatement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankStatementLine" (
    "id" TEXT NOT NULL,
    "statementId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "businessDate" DATE NOT NULL,
    "direction" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CNY',
    "description" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,

    CONSTRAINT "BankStatementLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reconciliation" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paymentId" TEXT NOT NULL,
    "statementLineId" TEXT NOT NULL,
    "accountingEventId" TEXT NOT NULL,

    CONSTRAINT "Reconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankDifference" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "statementLineId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "resolvedById" TEXT,
    "resolution" TEXT,

    CONSTRAINT "BankDifference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TreasuryApprovalHistory" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "receivableId" TEXT,
    "payableId" TEXT,
    "paymentId" TEXT,
    "revision" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TreasuryApprovalHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TreasuryMutation" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TreasuryMutation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryPolicyVersion_code_key" ON "TreasuryPolicyVersion"("code");

-- CreateIndex
CREATE UNIQUE INDEX "TradeInvoice_code_key" ON "TradeInvoice"("code");

-- CreateIndex
CREATE UNIQUE INDEX "TradeInvoice_bookId_invoiceKey_key" ON "TradeInvoice"("bookId", "invoiceKey");

-- CreateIndex
CREATE UNIQUE INDEX "TradeCandidate_code_key" ON "TradeCandidate"("code");

-- CreateIndex
CREATE UNIQUE INDEX "TradeCandidate_bookId_canonicalKey_key" ON "TradeCandidate"("bookId", "canonicalKey");

-- CreateIndex
CREATE UNIQUE INDEX "Receivable_code_key" ON "Receivable"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Receivable_candidateId_key" ON "Receivable"("candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "Receivable_accountingEventId_key" ON "Receivable"("accountingEventId");

-- CreateIndex
CREATE INDEX "Receivable_bookId_status_dueDate_idx" ON "Receivable"("bookId", "status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "Payable_code_key" ON "Payable"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Payable_candidateId_key" ON "Payable"("candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "Payable_accountingEventId_key" ON "Payable"("accountingEventId");

-- CreateIndex
CREATE INDEX "Payable_bookId_status_dueDate_idx" ON "Payable"("bookId", "status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryAccount_code_key" ON "TreasuryAccount"("code");

-- CreateIndex
CREATE INDEX "TreasuryAccount_bookId_idx" ON "TreasuryAccount"("bookId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_code_key" ON "Payment"("code");

-- CreateIndex
CREATE INDEX "Payment_bookId_status_expectedDate_idx" ON "Payment"("bookId", "status", "expectedDate");

-- CreateIndex
CREATE UNIQUE INDEX "OpenItem_receivableId_key" ON "OpenItem"("receivableId");

-- CreateIndex
CREATE UNIQUE INDEX "OpenItem_payableId_key" ON "OpenItem"("payableId");

-- CreateIndex
CREATE UNIQUE INDEX "OpenItem_paymentId_key" ON "OpenItem"("paymentId");

-- CreateIndex
CREATE INDEX "OpenItem_bookId_side_dueDate_idx" ON "OpenItem"("bookId", "side", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "SettlementAllocation_code_key" ON "SettlementAllocation"("code");

-- CreateIndex
CREATE UNIQUE INDEX "SettlementAllocation_reversalOfId_key" ON "SettlementAllocation"("reversalOfId");

-- CreateIndex
CREATE INDEX "SettlementAllocation_debitItemId_idx" ON "SettlementAllocation"("debitItemId");

-- CreateIndex
CREATE INDEX "SettlementAllocation_creditItemId_idx" ON "SettlementAllocation"("creditItemId");

-- CreateIndex
CREATE UNIQUE INDEX "BankStatement_code_key" ON "BankStatement"("code");

-- CreateIndex
CREATE UNIQUE INDEX "BankStatement_accountId_statementKey_key" ON "BankStatement"("accountId", "statementKey");

-- CreateIndex
CREATE INDEX "BankStatementLine_accountId_businessDate_idx" ON "BankStatementLine"("accountId", "businessDate");

-- CreateIndex
CREATE UNIQUE INDEX "BankStatementLine_accountId_externalId_key" ON "BankStatementLine"("accountId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "Reconciliation_code_key" ON "Reconciliation"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Reconciliation_paymentId_key" ON "Reconciliation"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "Reconciliation_statementLineId_key" ON "Reconciliation"("statementLineId");

-- CreateIndex
CREATE UNIQUE INDEX "Reconciliation_accountingEventId_key" ON "Reconciliation"("accountingEventId");

-- CreateIndex
CREATE UNIQUE INDEX "BankDifference_code_key" ON "BankDifference"("code");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryMutation_actorId_requestKey_key" ON "TreasuryMutation"("actorId", "requestKey");

-- AddForeignKey
ALTER TABLE "TreasuryPolicyVersion" ADD CONSTRAINT "TreasuryPolicyVersion_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryPolicyVersion" ADD CONSTRAINT "TreasuryPolicyVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInvoice" ADD CONSTRAINT "TradeInvoice_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInvoice" ADD CONSTRAINT "TradeInvoice_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInvoice" ADD CONSTRAINT "TradeInvoice_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInvoice" ADD CONSTRAINT "TradeInvoice_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeCandidate" ADD CONSTRAINT "TradeCandidate_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeCandidate" ADD CONSTRAINT "TradeCandidate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeCandidate" ADD CONSTRAINT "TradeCandidate_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "TreasuryPolicyVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeCandidate" ADD CONSTRAINT "TradeCandidate_receivableSourceId_fkey" FOREIGN KEY ("receivableSourceId") REFERENCES "ReceivableSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeCandidate" ADD CONSTRAINT "TradeCandidate_payableSourceId_fkey" FOREIGN KEY ("payableSourceId") REFERENCES "PayableSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeCandidate" ADD CONSTRAINT "TradeCandidate_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "TradeInvoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeCandidate" ADD CONSTRAINT "TradeCandidate_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeCandidate" ADD CONSTRAINT "TradeCandidate_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receivable" ADD CONSTRAINT "Receivable_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receivable" ADD CONSTRAINT "Receivable_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receivable" ADD CONSTRAINT "Receivable_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "TradeCandidate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receivable" ADD CONSTRAINT "Receivable_originalId_fkey" FOREIGN KEY ("originalId") REFERENCES "Receivable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receivable" ADD CONSTRAINT "Receivable_accountingEventId_fkey" FOREIGN KEY ("accountingEventId") REFERENCES "AccountingEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receivable" ADD CONSTRAINT "Receivable_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receivable" ADD CONSTRAINT "Receivable_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payable" ADD CONSTRAINT "Payable_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payable" ADD CONSTRAINT "Payable_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payable" ADD CONSTRAINT "Payable_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "TradeCandidate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payable" ADD CONSTRAINT "Payable_originalId_fkey" FOREIGN KEY ("originalId") REFERENCES "Payable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payable" ADD CONSTRAINT "Payable_accountingEventId_fkey" FOREIGN KEY ("accountingEventId") REFERENCES "AccountingEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payable" ADD CONSTRAINT "Payable_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payable" ADD CONSTRAINT "Payable_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryAccount" ADD CONSTRAINT "TreasuryAccount_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryAccount" ADD CONSTRAINT "TreasuryAccount_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "TreasuryAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_refundItemId_fkey" FOREIGN KEY ("refundItemId") REFERENCES "OpenItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_executedById_fkey" FOREIGN KEY ("executedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenItem" ADD CONSTRAINT "OpenItem_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenItem" ADD CONSTRAINT "OpenItem_receivableId_fkey" FOREIGN KEY ("receivableId") REFERENCES "Receivable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenItem" ADD CONSTRAINT "OpenItem_payableId_fkey" FOREIGN KEY ("payableId") REFERENCES "Payable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenItem" ADD CONSTRAINT "OpenItem_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenItem" ADD CONSTRAINT "OpenItem_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenItem" ADD CONSTRAINT "OpenItem_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementAllocation" ADD CONSTRAINT "SettlementAllocation_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementAllocation" ADD CONSTRAINT "SettlementAllocation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementAllocation" ADD CONSTRAINT "SettlementAllocation_debitItemId_fkey" FOREIGN KEY ("debitItemId") REFERENCES "OpenItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementAllocation" ADD CONSTRAINT "SettlementAllocation_creditItemId_fkey" FOREIGN KEY ("creditItemId") REFERENCES "OpenItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementAllocation" ADD CONSTRAINT "SettlementAllocation_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "SettlementAllocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentDimension" ADD CONSTRAINT "PaymentDimension_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentDimension" ADD CONSTRAINT "PaymentDimension_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentDimension" ADD CONSTRAINT "PaymentDimension_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "ProjectMilestone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentDimension" ADD CONSTRAINT "PaymentDimension_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatement" ADD CONSTRAINT "BankStatement_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatement" ADD CONSTRAINT "BankStatement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatement" ADD CONSTRAINT "BankStatement_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "TreasuryAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatementLine" ADD CONSTRAINT "BankStatementLine_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "BankStatement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatementLine" ADD CONSTRAINT "BankStatementLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "TreasuryAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reconciliation" ADD CONSTRAINT "Reconciliation_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reconciliation" ADD CONSTRAINT "Reconciliation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reconciliation" ADD CONSTRAINT "Reconciliation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reconciliation" ADD CONSTRAINT "Reconciliation_statementLineId_fkey" FOREIGN KEY ("statementLineId") REFERENCES "BankStatementLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reconciliation" ADD CONSTRAINT "Reconciliation_accountingEventId_fkey" FOREIGN KEY ("accountingEventId") REFERENCES "AccountingEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankDifference" ADD CONSTRAINT "BankDifference_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankDifference" ADD CONSTRAINT "BankDifference_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankDifference" ADD CONSTRAINT "BankDifference_statementLineId_fkey" FOREIGN KEY ("statementLineId") REFERENCES "BankStatementLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankDifference" ADD CONSTRAINT "BankDifference_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryApprovalHistory" ADD CONSTRAINT "TreasuryApprovalHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryApprovalHistory" ADD CONSTRAINT "TreasuryApprovalHistory_receivableId_fkey" FOREIGN KEY ("receivableId") REFERENCES "Receivable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryApprovalHistory" ADD CONSTRAINT "TreasuryApprovalHistory_payableId_fkey" FOREIGN KEY ("payableId") REFERENCES "Payable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryApprovalHistory" ADD CONSTRAINT "TreasuryApprovalHistory_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryMutation" ADD CONSTRAINT "TreasuryMutation_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreasuryMutation" ADD CONSTRAINT "TreasuryMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
