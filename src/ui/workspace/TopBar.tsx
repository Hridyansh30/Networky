import { href, navigate } from '../../app/router';
import { AccountRepository } from '../../storage/accountProjects';
import { useProjectStore } from '../../store/projectStore';
import { useSimStore } from '../../store/simStore';
import { useTopologyStore } from '../../store/topologyStore';
import { CommitField } from '../CommitField';
import { confirmAction } from '../Confirm';
import { Icon, Logo } from '../icons';
import { openFileDialog } from '../openFile';
import { useUiStore } from '../../store/uiStore';
import { ThemeToggle } from '../TopNav';
import { useAccountStore } from '../../store/accountStore';
import { accountsRequired } from '../../store/signInToSubmit';

export async function saveProject() {
  try {
    await useProjectStore.getState().save();
    const { id } = useProjectStore.getState();
    if (id) navigate({ page: 'workspace', projectId: id }, true);
    const where = useProjectStore.getState().savedWhere;
    const signedIn = useProjectStore.getState().repo instanceof AccountRepository;
    useTopologyStore.getState().notify(savedMessage(where, signedIn), 'info');
  } catch (e) {
    useTopologyStore.getState().notify(`Could not save: ${e instanceof Error ? e.message : e}`);
  }
}

/**
 * What a save says. A guest's save lives only in this browser, and on a
 * shared computer the next person to sign in takes it into their account
 * (Kavya's rule: saving is the learner's responsibility). So where accounts
 * exist, the guest is told to sign in to keep it.
 */
export function savedMessage(where: 'account' | 'browser' | null, signedIn: boolean): string {
  if (where === 'account') return 'Saved to your account';
  if (signedIn) return 'Saved in this browser: your account could not be reached';
  const { status, meta } = useAccountStore.getState();
  return accountsRequired(status, meta) ? 'Saved in this browser only. Sign in to keep it on your account.' : 'Saved in this browser';
}

export function TopBar() {
  const name = useProjectStore((s) => s.name);
  useTopologyStore((s) => s.topology);
  useTopologyStore((s) => s.layout);
  const dirty = useProjectStore((s) => s.isDirty)();
  const canUndo = useTopologyStore((s) => s.past.length > 0);
  const canRedo = useTopologyStore((s) => s.future.length > 0);
  const mode = useSimStore((s) => s.mode);
  const setMode = useSimStore((s) => s.setMode);

  const confirmDiscard = async () => !dirty || confirmAction({ title: 'Discard unsaved changes?', message: `“${name}” has changes you haven't saved. Save first to keep them.`, confirmLabel: 'Discard changes', danger: true });

  return (
    <header className="topbar">
      <a className="brand" href={href({ page: 'projects' })} title="Back to projects">
        <Logo size={26} />
      </a>
      <div className="project-name">
        <CommitField
          value={name}
          ariaLabel="Project name"
          onCommit={(v) => {
            useProjectStore.getState().rename(v);
            return null;
          }}
        />
        <span className={`save-state ${dirty ? 'dirty' : ''}`}>{dirty ? 'Unsaved changes' : 'Saved'}</span>
      </div>
      <div className="topbar-group">
        <button
          className="btn sm ghost"
          onClick={async () => {
            if (!(await confirmDiscard())) return;
            useProjectStore.getState().newProject();
            navigate({ page: 'workspace' }, true);
          }}
          title="New empty network"
        >
          <Icon.Plus size={16} /> New
        </button>
        <button
          className="btn sm ghost"
          onClick={async () => {
            if ((await confirmDiscard()) && (await openFileDialog())) navigate({ page: 'workspace' }, true);
          }}
          title="Open a .networky.json file"
        >
          <Icon.Folder size={16} /> Open
        </button>
        <button className="btn sm ghost" onClick={saveProject} title="Save (Ctrl+S): to your account when signed in, otherwise in this browser">
          <Icon.Save size={16} /> Save
        </button>
        <button className="btn sm ghost" onClick={() => useUiStore.getState().setInterop('import')} title="Import a Cisco IOS configuration">
          <Icon.Terminal size={16} /> Import
        </button>
        <button className="btn sm ghost" onClick={() => useUiStore.getState().setInterop('export')} title="Export as a Networky file, Cisco IOS configs or Terraform for AWS">
          <Icon.Download size={16} /> Export
        </button>
      </div>
      <div className="topbar-group">
        <button className="icon-btn" onClick={() => useTopologyStore.getState().undo()} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
          <Icon.Undo />
        </button>
        <button className="icon-btn" onClick={() => useTopologyStore.getState().redo()} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
          <Icon.Redo />
        </button>
      </div>
      <span className="spacer" />
      <div className="mode-switch" role="radiogroup" aria-label="Mode">
        <button role="radio" aria-checked={mode === 'realtime'} className={mode === 'realtime' ? 'on' : ''} onClick={() => setMode('realtime')} title="Converged network; everything answers instantly">
          <Icon.Clock size={16} /> Realtime
        </button>
        <button role="radio" aria-checked={mode === 'simulation'} className={mode === 'simulation' ? 'on' : ''} onClick={() => setMode('simulation')} title="Watch packets hop by hop">
          <Icon.Play size={14} /> Simulation
        </button>
      </div>
      <ThemeToggle />
    </header>
  );
}
