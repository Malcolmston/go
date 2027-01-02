DROP TRIGGER code_proposal_transition_guard;
-- Enforce the approval sequence in storage as well as in the request handlers.
CREATE TRIGGER code_proposal_transition_guard BEFORE UPDATE ON code_proposals
WHEN COALESCE((
 NEW.revision=OLD.revision+1 AND (
 (OLD.state='pending' AND NEW.state='withdrawn' AND NEW.last_actor=OLD.owner_id) OR
 (OLD.state='pending' AND NEW.state IN ('approved','rejected') AND NEW.reviewer_id IS NOT NULL AND NEW.reviewer_id=NEW.last_actor AND NEW.reviewer_id<>OLD.owner_id) OR
 (OLD.state='approved' AND NEW.state='queued' AND NEW.publisher_id IS NOT NULL AND NEW.publisher_id=NEW.last_actor AND NEW.publisher_id<>OLD.owner_id AND NEW.publisher_id<>OLD.reviewer_id AND length(trim(NEW.validation_note))>0) OR
 (OLD.state='queued' AND NEW.state='publishing' AND NEW.runner_id IS NOT NULL AND NEW.runner_id=NEW.last_actor AND NEW.runner_id<>OLD.owner_id AND NEW.runner_id<>OLD.reviewer_id AND NEW.runner_id<>OLD.publisher_id) OR
 (OLD.state='publishing' AND NEW.state='published' AND NEW.runner_id=OLD.runner_id AND NEW.last_actor=OLD.runner_id AND length(NEW.published_sha)=40)
 )),0)=0
 OR (OLD.reviewer_id IS NOT NULL AND (NEW.reviewer_id IS NOT OLD.reviewer_id OR NEW.reviewer_note IS NOT OLD.reviewer_note))
 OR (OLD.publisher_id IS NOT NULL AND (NEW.publisher_id IS NOT OLD.publisher_id OR NEW.validation_note IS NOT OLD.validation_note))
 OR (OLD.runner_id IS NOT NULL AND NEW.runner_id IS NOT OLD.runner_id)
BEGIN SELECT RAISE(ABORT,'invalid publication transition'); END;
