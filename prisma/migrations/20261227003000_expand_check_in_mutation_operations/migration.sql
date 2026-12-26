ALTER TABLE "check_in_mutations"
    DROP CONSTRAINT "check_in_mutations_operation_check";

ALTER TABLE "check_in_mutations"
    ADD CONSTRAINT "check_in_mutations_operation_check"
    CHECK (
        "operation" IN (
            'UPSERT',
            'DELETE',
            'TODO_COMPLETE',
            'TODO_REOPEN'
        )
    );
