"""Passive Codex v2 journal producer. Never returns host instructions."""
import argparse, hashlib, json, sys, time, uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'transport'))
import journal
import reconciliation
MAPPING=dict(zip(('SessionStart','UserPromptSubmit','PreModelRequest','PreToolUse','PostToolUse','PermissionRequest','SubagentStart','SubagentStop','Interrupt','Stop','SessionEnd'),('session-start','prompt-submitted','model-request','tool-start','tool-end','permission-request','worker-start','worker-end','interrupted','turn-stop','session-end')))

def normalize(raw):
    if type(raw) is not dict: raise ValueError('object required')
    event, session=raw.get('hook_event_name'),raw.get('session_id')
    if type(event) is not str or event not in MAPPING or type(session) is not str or not session.strip() or len(session)>256: raise ValueError('invalid hook')
    return {'schema':journal.SCHEMA,'host':'codex','provenance':'unverified','session':hashlib.sha256(session.encode('utf-8')).hexdigest(),'event':MAPPING[event],'received_at':journal.now()}

def receive_details(raw, destination):
    """One invocation; lock retries share the same local attempt identity."""
    result={'schema':reconciliation.RECEIPT_SCHEMA,'attempt_id':uuid.uuid4().hex,
            'observation_id':'unassigned','append_attempts':0,
            'outcome':'delivery-unknown','host_delivery':'unknown','receipt':'unassigned'}
    try:
        if len(raw)>262144: raise ValueError('input size')
        observation=normalize(journal.decode(raw))
    except (ValueError,UnicodeError,RecursionError):
        result['outcome']='rejected-input'
        return result
    result['observation_id']=uuid.uuid4().hex
    for attempt in range(10):
        result['append_attempts']=attempt+1
        try:
            epoch, record=journal.append_with_receipt(destination,observation)
        except journal.BusyError:
            if attempt<9:
                time.sleep(.025)
                continue
            result['outcome']='transport-busy'
        except journal.CapacityError: result['outcome']='capacity-reached'
        except journal.IntegrityError: result['outcome']='integrity-failure'
        except journal.CommitUncertainError: result['outcome']='delivery-unknown'
        except (ValueError,OSError,UnicodeError,RecursionError): result['outcome']='transport-unavailable'
        else:
            try: result['receipt']=reconciliation.locator(epoch,record)
            except (ValueError,TypeError,UnicodeError): result['outcome']='delivery-unknown'
            else: result['outcome']='accepted'
        return result
    return result

def receive(raw, destination):
    """Compatibility API; local outcome only."""
    return receive_details(raw,destination)['outcome']

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--output',required=True)
    reports=p.add_mutually_exclusive_group()
    reports.add_argument('--report-outcome',action='store_true',help='include successful local receipts on stderr')
    reports.add_argument('--report-identity',action='store_true',help='emit opt-in local identity diagnostic on stderr')
    args=p.parse_args()
    try: details=receive_details(sys.stdin.buffer.read(262145),args.output)
    except OSError:
        details={'schema':reconciliation.RECEIPT_SCHEMA,'attempt_id':uuid.uuid4().hex,
                 'observation_id':'unassigned','append_attempts':0,'outcome':'delivery-unknown',
                 'host_delivery':'unknown','receipt':'unassigned'}
    outcome=details['outcome']
    if args.report_identity:
        print(json.dumps(details,separators=(',',':')),file=sys.stderr)
    elif outcome!='accepted' or args.report_outcome:
        print(json.dumps({'schema':'verity.receipt-outcome/1','outcome':outcome,'host_delivery':'unknown'},separators=(',',':')),file=sys.stderr)
    return 0
if __name__=='__main__': sys.exit(main())
