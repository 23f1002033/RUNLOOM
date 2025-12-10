import React, { useState, useReducer, useEffect, useMemo, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { 
  LineChart, Line, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar 
} from 'recharts';
import { 
  Layout, Play, AlertTriangle, CheckCircle2, MoreHorizontal, 
  Plus, Upload, FileText, Activity, Zap, BrainCircuit, X, 
  ArrowRight, Mail, ChevronRight, BarChart3, Users, Lock, Unlock
} from 'lucide-react';

// --- TYPES ---

type Priority = 'Critical' | 'High' | 'Med' | 'Low';
type Status = 'Backlog' | 'In Progress' | 'Blocked' | 'Done';

interface Task {
  id: string;
  title: string;
  owner: string;
  dueDate: string;
  priority: Priority;
  status: Status;
  linkedOutcomeId?: string;
  isRisk?: boolean;
}

interface Outcome {
  id: string;
  title: string;
  targetMetric: string;
  targetValue: string;
  currentValue: string;
  deadline: string;
  confidence: number; // 0-100
  trend: 'up' | 'down' | 'flat';
  status: 'On Track' | 'At Risk' | 'Off Track';
}

interface KPIPoint {
  date: string;
  value: number;
}

interface KPISet {
  id: string;
  title: string;
  data: KPIPoint[];
  color: string;
}

interface Insight {
  id: string;
  text: string;
  type: 'risk' | 'success' | 'neutral';
  timestamp: Date;
}

interface AgentSuggestion {
  id: string;
  agentName: string; // "Risk Agent", "Execution Agent", etc.
  text: string;
  reasoning: string;
  actionLabel: string;
  onApply: (dispatch: React.Dispatch<Action>) => void;
}

// --- STATE MANAGEMENT ---

interface AppState {
  tasks: Task[];
  outcomes: Outcome[];
  kpis: KPISet[];
  insights: Insight[];
  suggestions: AgentSuggestion[];
  demoMode: boolean;
  modalOpen: 'none' | 'meeting' | 'csv';
}

type Action =
  | { type: 'INIT_DEMO' }
  | { type: 'ADD_TASK'; payload: Task }
  | { type: 'UPDATE_TASK_STATUS'; payload: { taskId: string; status: Status } }
  | { type: 'UPDATE_OUTCOME_CONFIDENCE'; payload: { outcomeId: string; confidence: number } }
  | { type: 'ADD_INSIGHT'; payload: Insight }
  | { type: 'ADD_SUGGESTION'; payload: AgentSuggestion }
  | { type: 'DISMISS_SUGGESTION'; payload: string }
  | { type: 'SET_MODAL'; payload: 'none' | 'meeting' | 'csv' }
  | { type: 'IMPORT_MEETING_TASKS'; payload: Task[] }
  | { type: 'IMPORT_CSV_DATA'; payload: { kpi: KPISet, insights: Insight[] } };

const initialState: AppState = {
  tasks: [],
  outcomes: [],
  kpis: [],
  insights: [],
  suggestions: [],
  demoMode: true,
  modalOpen: 'none',
};

// --- MOCK DATA GENERATORS ---

const generateDemoData = (): AppState => {
  return {
    modalOpen: 'none',
    demoMode: true,
    tasks: [
      { id: 't1', title: 'Fix onboarding auth bug', owner: 'Alex', dueDate: 'Today', priority: 'Critical', status: 'Blocked', linkedOutcomeId: 'o1', isRisk: true },
      { id: 't2', title: 'Draft Q4 marketing content', owner: 'Sarah', dueDate: 'Fri', priority: 'Med', status: 'In Progress', linkedOutcomeId: 'o1' },
      { id: 't3', title: 'Optimize DB queries', owner: 'Jim', dueDate: 'Next Week', priority: 'High', status: 'Backlog', linkedOutcomeId: 'o2' },
      { id: 't4', title: 'Update privacy policy', owner: 'Legal', dueDate: 'Mon', priority: 'Low', status: 'Done', linkedOutcomeId: 'o2' },
      { id: 't5', title: 'Conduct user interviews', owner: 'Sarah', dueDate: 'Wed', priority: 'High', status: 'In Progress', linkedOutcomeId: 'o1' },
    ],
    outcomes: [
      { id: 'o1', title: 'Increase Activation to 30%', targetMetric: 'Activation Rate', targetValue: '30%', currentValue: '24%', deadline: 'Oct 31', confidence: 65, trend: 'flat', status: 'At Risk' },
      { id: 'o2', title: 'Reduce Churn < 5%', targetMetric: 'Churn Rate', targetValue: '5%', currentValue: '4.2%', deadline: 'Dec 15', confidence: 92, trend: 'down', status: 'On Track' },
    ],
    kpis: [
      {
        id: 'k1',
        title: 'Weekly Activation Rate',
        color: '#818cf8', // Indigo 400
        data: [
          { date: 'W1', value: 12 }, { date: 'W2', value: 18 }, { date: 'W3', value: 15 }, { date: 'W4', value: 22 }, { date: 'W5', value: 24 }
        ]
      }
    ],
    insights: [
      { id: 'i1', text: 'Activation rate stalled in Week 3.', type: 'risk', timestamp: new Date() },
      { id: 'i2', text: 'Churn remains healthy below 5%.', type: 'success', timestamp: new Date() }
    ],
    suggestions: [
      {
        id: 's1',
        agentName: 'Risk Agent',
        text: 'Outcome "Activation" is at risk due to blocked tasks.',
        reasoning: 'Task "Fix onboarding auth bug" has been blocked for 2 days, directly impacting the activation metric.',
        actionLabel: 'Escalate Priority',
        onApply: (dispatch) => {
           dispatch({ type: 'UPDATE_TASK_STATUS', payload: { taskId: 't1', status: 'In Progress' } });
           dispatch({ type: 'ADD_INSIGHT', payload: { id: Date.now().toString(), text: 'Escalated onboarding bug to In Progress.', type: 'neutral', timestamp: new Date() }});
        }
      }
    ]
  };
};

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'INIT_DEMO':
      return generateDemoData();
    case 'ADD_TASK':
      return { ...state, tasks: [...state.tasks, action.payload] };
    case 'UPDATE_TASK_STATUS':
      return {
        ...state,
        tasks: state.tasks.map(t => t.id === action.payload.taskId ? { ...t, status: action.payload.status } : t)
      };
    case 'UPDATE_OUTCOME_CONFIDENCE':
      return {
        ...state,
        outcomes: state.outcomes.map(o => o.id === action.payload.outcomeId ? { ...o, confidence: action.payload.confidence } : o)
      };
    case 'ADD_INSIGHT':
      return { ...state, insights: [action.payload, ...state.insights] };
    case 'ADD_SUGGESTION':
      if (state.suggestions.some(s => s.text === action.payload.text)) return state; // Dedupe
      return { ...state, suggestions: [...state.suggestions, action.payload] };
    case 'DISMISS_SUGGESTION':
      return { ...state, suggestions: state.suggestions.filter(s => s.id !== action.payload) };
    case 'SET_MODAL':
      return { ...state, modalOpen: action.payload };
    case 'IMPORT_MEETING_TASKS':
      return { 
        ...state, 
        tasks: [...state.tasks, ...action.payload],
        modalOpen: 'none',
        insights: [{ id: Date.now().toString(), text: `Imported ${action.payload.length} tasks from meeting transcript.`, type: 'neutral', timestamp: new Date() }, ...state.insights]
      };
    case 'IMPORT_CSV_DATA':
      return {
        ...state,
        kpis: [action.payload.kpi, ...state.kpis], // Prepend new chart
        insights: [...action.payload.insights, ...state.insights],
        modalOpen: 'none'
      };
    default:
      return state;
  }
}

// --- COMPONENTS ---

const Badge = ({ children, color = 'slate' }: { children: React.ReactNode, color?: string }) => {
  const colors: Record<string, string> = {
    slate: 'bg-slate-800 text-slate-300 border-slate-700',
    indigo: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
    rose: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
    emerald: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    amber: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  };
  return (
    <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider border ${colors[color] || colors.slate}`}>
      {children}
    </span>
  );
};

const TaskCard = ({ task, dispatch }: { task: Task; dispatch: React.Dispatch<Action> }) => {
  const nextStatus = (current: Status): Status => {
    if (current === 'Backlog') return 'In Progress';
    if (current === 'In Progress') return 'Done';
    if (current === 'Blocked') return 'In Progress';
    return 'Backlog';
  };

  const priorityColor = task.priority === 'Critical' ? 'rose' : task.priority === 'High' ? 'amber' : 'slate';

  return (
    <div className={`group relative p-3 rounded-lg bg-slate-800/40 border border-slate-700/50 hover:bg-slate-800/80 hover:border-slate-600 transition-all cursor-grab active:cursor-grabbing mb-2 ${task.isRisk ? 'border-l-2 border-l-rose-500' : ''}`}>
      <div className="flex justify-between items-start mb-2">
        <span className="text-xs font-medium text-slate-400">{task.owner}</span>
        <Badge color={priorityColor}>{task.priority}</Badge>
      </div>
      <h4 className="text-sm font-medium text-slate-200 mb-3 leading-tight">{task.title}</h4>
      <div className="flex justify-between items-center text-[10px] text-slate-500 font-mono">
        <span>Due: {task.dueDate}</span>
        {task.linkedOutcomeId && <span className="text-indigo-400">Linked</span>}
      </div>
      
      {/* Quick Actions overlay on hover */}
      <div className="absolute inset-0 bg-slate-900/90 backdrop-blur-[1px] opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 rounded-lg pointer-events-none group-hover:pointer-events-auto">
         <button 
           onClick={() => dispatch({ type: 'UPDATE_TASK_STATUS', payload: { taskId: task.id, status: 'Blocked' } })}
           className="p-1.5 rounded bg-rose-500/20 text-rose-400 hover:bg-rose-500/40" title="Block">
           <Lock size={14} />
         </button>
         <button 
           onClick={() => dispatch({ type: 'UPDATE_TASK_STATUS', payload: { taskId: task.id, status: nextStatus(task.status) } })}
           className="p-1.5 rounded bg-indigo-500/20 text-indigo-400 hover:bg-indigo-500/40" title="Advance">
           <ArrowRight size={14} />
         </button>
      </div>
    </div>
  );
};

const KanbanColumn = ({ title, tasks, status, dispatch }: { title: string; tasks: Task[]; status: Status; dispatch: React.Dispatch<Action> }) => {
  const columnTasks = tasks.filter(t => t.status === status);
  
  return (
    <div className="flex flex-col h-full bg-slate-900/30 rounded-xl border border-slate-800/50">
      <div className="p-3 border-b border-slate-800/50 flex justify-between items-center">
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest">{title}</h3>
        <span className="text-xs text-slate-500 font-mono">{columnTasks.length}</span>
      </div>
      <div className="flex-1 p-2 overflow-y-auto min-h-[100px]">
        {columnTasks.map(task => <TaskCard key={task.id} task={task} dispatch={dispatch} />)}
        {columnTasks.length === 0 && <div className="h-20 flex items-center justify-center text-slate-700 text-xs italic">No tasks</div>}
      </div>
    </div>
  );
};

const OutcomeCard = ({ outcome }: { outcome: Outcome }) => {
  const getStatusColor = (s: string) => {
    if (s === 'At Risk') return 'rose';
    if (s === 'Off Track') return 'slate';
    return 'emerald';
  };

  return (
    <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 hover:border-slate-700 transition-all group">
      <div className="flex justify-between items-start mb-3">
        <div className="flex flex-col">
          <span className="text-[10px] text-slate-500 font-mono uppercase tracking-widest mb-1">{outcome.targetMetric}</span>
          <h3 className="text-sm font-semibold text-slate-200">{outcome.title}</h3>
        </div>
        <Badge color={getStatusColor(outcome.status)}>{outcome.status}</Badge>
      </div>
      
      <div className="flex items-end gap-2 mb-2">
        <span className="text-2xl font-mono text-white">{outcome.currentValue}</span>
        <span className="text-xs text-slate-500 mb-1">/ {outcome.targetValue} target</span>
      </div>

      <div className="relative h-1.5 w-full bg-slate-800 rounded-full overflow-hidden mb-3">
        <div 
          className={`absolute top-0 left-0 h-full rounded-full transition-all duration-1000 ${outcome.confidence < 50 ? 'bg-rose-500' : 'bg-indigo-500'}`} 
          style={{ width: `${outcome.confidence}%` }} 
        />
      </div>
      
      <div className="flex justify-between text-[10px] text-slate-400">
        <span className="flex items-center gap-1"><BrainCircuit size={10} /> AI Confidence: {outcome.confidence}%</span>
        <span>Deadline: {outcome.deadline}</span>
      </div>
    </div>
  );
};

const AgentDock = ({ suggestions, dispatch }: { suggestions: AgentSuggestion[]; dispatch: React.Dispatch<Action> }) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (suggestions.length === 0) return null;

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 w-full max-w-2xl px-4 z-50">
      <div className="bg-slate-900/90 backdrop-blur-xl border border-indigo-500/30 shadow-2xl shadow-indigo-500/10 rounded-2xl overflow-hidden flex flex-col animate-in slide-in-from-bottom-5 duration-500">
        {/* Header */}
        <div className="h-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500" />
        
        {suggestions.map((suggestion) => (
           <div key={suggestion.id} className="p-4 border-b border-slate-800/50 last:border-0">
             <div className="flex items-start gap-3">
               <div className="p-2 rounded-full bg-indigo-500/10 text-indigo-400 shrink-0 mt-1">
                 <Zap size={16} />
               </div>
               <div className="flex-1">
                 <div className="flex justify-between items-center mb-1">
                    <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">{suggestion.agentName}</span>
                    <button onClick={() => dispatch({ type: 'DISMISS_SUGGESTION', payload: suggestion.id })} className="text-slate-500 hover:text-slate-300">
                      <X size={14} />
                    </button>
                 </div>
                 <p className="text-sm text-slate-200 mb-2">{suggestion.text}</p>
                 
                 {expandedId === suggestion.id && (
                   <div className="mb-3 p-3 rounded bg-slate-800/50 text-xs text-slate-300 border-l-2 border-indigo-500">
                     <span className="font-bold block mb-1">Reasoning:</span>
                     {suggestion.reasoning}
                   </div>
                 )}

                 <div className="flex gap-3">
                   <button 
                     onClick={() => {
                       suggestion.onApply(dispatch);
                       dispatch({ type: 'DISMISS_SUGGESTION', payload: suggestion.id });
                     }}
                     className="px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
                   >
                     {suggestion.actionLabel}
                   </button>
                   <button 
                     onClick={() => setExpandedId(expandedId === suggestion.id ? null : suggestion.id)}
                     className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
                   >
                     {expandedId === suggestion.id ? 'Hide Logic' : 'View Logic'}
                   </button>
                 </div>
               </div>
             </div>
           </div>
        ))}
      </div>
    </div>
  );
};

const MeetingModal = ({ onClose, dispatch }: { onClose: () => void; dispatch: React.Dispatch<Action> }) => {
  const [text, setText] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const handleAnalyze = () => {
    setIsAnalyzing(true);
    setTimeout(() => {
      // Heuristic extraction simulation
      const lines = text.split('\n');
      const newTasks: Task[] = [];
      
      // Simple regex heuristics for demo
      const todoRegex = /(?:action item|todo|task):\s*(.*)/i;
      const dateRegex = /(?:by|due)\s*(\w+\s\d+)/i;
      const ownerRegex = /@(\w+)/;

      lines.forEach((line, i) => {
        if (line.match(todoRegex) || line.trim().startsWith('- [ ]') || line.trim().startsWith('*')) {
          const title = line.replace(todoRegex, '$1').replace(/^-\s*\[\s*\]\s*/, '').replace(/^\*\s*/, '').trim();
          if (title.length > 5) {
            newTasks.push({
              id: `mt-${Date.now()}-${i}`,
              title,
              owner: line.match(ownerRegex)?.[1] || 'Unassigned',
              dueDate: line.match(dateRegex)?.[1] || 'Next Sprint',
              priority: 'Med',
              status: 'Backlog',
              linkedOutcomeId: 'o1' // Default link for demo
            });
          }
        }
      });

      // Fallback if no specific formatting found
      if (newTasks.length === 0 && text.length > 20) {
        newTasks.push({
           id: `mt-${Date.now()}`,
           title: `Review meeting notes: "${text.substring(0, 30)}..."`,
           owner: 'Me',
           dueDate: 'Tomorrow',
           priority: 'Med',
           status: 'Backlog'
        });
      }

      dispatch({ type: 'IMPORT_MEETING_TASKS', payload: newTasks });
      setIsAnalyzing(false);
    }, 1500);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="p-4 border-b border-slate-800 bg-slate-900 flex justify-between items-center">
          <div className="flex items-center gap-2 text-indigo-400">
            <Users size={18} />
            <h3 className="font-semibold text-white">Meeting Copilot</h3>
          </div>
          <button onClick={onClose}><X size={18} className="text-slate-500 hover:text-white" /></button>
        </div>
        <div className="p-6">
          <p className="text-sm text-slate-400 mb-4">Paste your raw meeting notes or transcript below. Runloom will extract tasks, assign owners, and link outcomes.</p>
          <textarea 
            className="w-full h-40 bg-slate-950 border border-slate-800 rounded-xl p-3 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 resize-none font-mono"
            placeholder="Example:
- [ ] Fix the login bug @Alex by Friday
- [ ] Draft marketing plan for Q4 (High priority)"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <div className="p-4 bg-slate-900 border-t border-slate-800 flex justify-end">
          <button 
            disabled={isAnalyzing || !text}
            onClick={handleAnalyze}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${isAnalyzing || !text ? 'bg-slate-800 text-slate-500 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-500 text-white'}`}
          >
            {isAnalyzing ? (
              <><Activity className="animate-spin" size={16} /> Analyzing...</>
            ) : (
              <><BrainCircuit size={16} /> Process Notes</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

const CSVModal = ({ onClose, dispatch }: { onClose: () => void; dispatch: React.Dispatch<Action> }) => {
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const handleProcess = () => {
    if (!file) return;
    setIsProcessing(true);
    
    // Simulate parsing delay
    setTimeout(() => {
        // Generate pseudo-random realistic chart data based on filename or random
        const newDataPoints = Array.from({ length: 7 }, (_, i) => ({
            date: `D${i+1}`,
            value: Math.floor(Math.random() * 100) + 50
        }));

        const newKPI: KPISet = {
            id: `kpi-${Date.now()}`,
            title: file.name.replace('.csv', '').replace(/_/g, ' ').toUpperCase(),
            data: newDataPoints,
            color: '#10b981' // Emerald
        };

        const insights: Insight[] = [
            { id: `ins-${Date.now()}`, text: `Imported ${file.name}: Detected positive trend in last 3 periods.`, type: 'success', timestamp: new Date() },
            { id: `ins-${Date.now()}-2`, text: 'Volatility detected in mid-period data points.', type: 'neutral', timestamp: new Date() }
        ];

        dispatch({ type: 'IMPORT_CSV_DATA', payload: { kpi: newKPI, insights } });
        setIsProcessing(false);
    }, 1500);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col">
        <div className="p-4 border-b border-slate-800 flex justify-between items-center">
            <h3 className="font-semibold text-white flex items-center gap-2"><BarChart3 size={18} className="text-emerald-400"/> Data Workspace</h3>
            <button onClick={onClose}><X size={18} className="text-slate-500 hover:text-white" /></button>
        </div>
        <div className="p-8 flex flex-col items-center justify-center border-dashed border-2 border-slate-800 m-6 rounded-xl bg-slate-950/50">
           <Upload size={32} className="text-slate-500 mb-3" />
           <p className="text-slate-300 text-sm font-medium mb-1">Upload CSV Export</p>
           <p className="text-slate-500 text-xs text-center max-w-[200px]">Drag and drop or click to select business data (Revenue, Churn, usage logs)</p>
           <input 
             type="file" 
             accept=".csv"
             className="hidden" 
             id="csv-upload"
             onChange={(e) => setFile(e.target.files?.[0] || null)} 
            />
           <label htmlFor="csv-upload" className="mt-4 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded-lg cursor-pointer transition-colors">
              {file ? file.name : "Select File"}
           </label>
        </div>
        <div className="p-4 bg-slate-900 border-t border-slate-800 flex justify-end">
             <button 
                disabled={!file || isProcessing}
                onClick={handleProcess}
                className={`px-4 py-2 rounded-lg text-sm font-medium ${!file || isProcessing ? 'bg-slate-800 text-slate-600' : 'bg-emerald-600 hover:bg-emerald-500 text-white'}`}
             >
                {isProcessing ? 'Parsing...' : 'Visualize Data'}
             </button>
        </div>
      </div>
    </div>
  );
};

// --- MAIN LAYOUT ---

const RunloomApp = () => {
  const [state, dispatch] = useReducer(reducer, initialState);

  // Initial Demo Load
  useEffect(() => {
    dispatch({ type: 'INIT_DEMO' });
  }, []);

  // --- AI SIMULATION LOOP ---
  // This effect simulates the "Agentic" backend monitoring the state
  useEffect(() => {
    const interval = setInterval(() => {
        // 1. RISK AGENT: Check for blocked high-priority tasks
        const blockedCritical = state.tasks.filter(t => t.status === 'Blocked' && t.priority === 'Critical');
        if (blockedCritical.length > 0) {
            dispatch({
                type: 'ADD_SUGGESTION',
                payload: {
                    id: `sug-risk-${Date.now()}`,
                    agentName: 'Risk Agent',
                    text: `${blockedCritical.length} Critical tasks are blocked. Recommendation: Swarm.`,
                    reasoning: `Tasks like "${blockedCritical[0].title}" are critical path. Delays here will impact the linked Outcome deadline.`,
                    actionLabel: 'Notify Team',
                    onApply: (d) => d({ type: 'ADD_INSIGHT', payload: { id: Date.now().toString(), text: 'Team notified via Slack integration.', type: 'neutral', timestamp: new Date() } })
                }
            });
        }

        // 2. EXECUTION AGENT: Check if Backlog is getting huge
        if (state.tasks.filter(t => t.status === 'Backlog').length > 6) {
             dispatch({
                type: 'ADD_SUGGESTION',
                payload: {
                    id: `sug-exec-${Date.now()}`,
                    agentName: 'Execution Agent',
                    text: 'Backlog is growing faster than throughput.',
                    reasoning: 'Velocity analysis suggests we need to pause new features and focus on debt or clearing the queue.',
                    actionLabel: 'Move 3 to Next Sprint',
                    onApply: (d) => d({ type: 'ADD_INSIGHT', payload: { id: Date.now().toString(), text: 'Moved low priority items to next sprint container.', type: 'neutral', timestamp: new Date() } })
                }
            });
        }

    }, 10000); // Run every 10s
    return () => clearInterval(interval);
  }, [state.tasks]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 font-sans selection:bg-indigo-500/30 overflow-hidden flex flex-col">
      
      {/* TOP NAVBAR */}
      <header className="h-16 border-b border-slate-800/60 bg-slate-950/80 backdrop-blur-sm flex items-center justify-between px-6 shrink-0 z-40">
        <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center text-white font-bold font-mono">
                R
            </div>
            <h1 className="text-lg font-bold tracking-tight text-white">RUNLOOM <span className="text-slate-600 font-normal mx-2">/</span> WORKSPACE</h1>
        </div>
        
        <div className="flex items-center gap-3">
             <button 
                onClick={() => dispatch({ type: 'SET_MODAL', payload: 'csv' })}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium transition-colors"
             >
                <BarChart3 size={14} /> Upload Data
             </button>
             <button 
                onClick={() => dispatch({ type: 'SET_MODAL', payload: 'meeting' })}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium transition-colors"
             >
                <Users size={14} /> Meeting Transcript
             </button>
             <div className="h-6 w-px bg-slate-800 mx-1"></div>
             <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-mono font-medium">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
                </span>
                LIVE DEMO
             </div>
        </div>
      </header>

      {/* MAIN BENTO GRID */}
      <main className="flex-1 p-6 grid grid-cols-12 gap-6 overflow-hidden max-h-[calc(100vh-64px)]">
        
        {/* LEFT PANEL: OUTCOMES (3 Cols) */}
        <section className="col-span-12 lg:col-span-3 flex flex-col gap-4 overflow-y-auto pr-2 pb-20">
             <div className="flex items-center justify-between mb-1">
                <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Strategic Outcomes</h2>
                <Plus size={14} className="text-slate-500 cursor-pointer hover:text-indigo-400" />
             </div>
             {state.outcomes.map(outcome => (
                 <OutcomeCard key={outcome.id} outcome={outcome} />
             ))}
             
             <div className="mt-6 pt-6 border-t border-slate-800/50">
                 <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">Live Insights</h2>
                 <div className="flex flex-col gap-3">
                    {state.insights.map(insight => (
                        <div key={insight.id} className="text-xs p-3 rounded-lg bg-slate-900 border border-slate-800/50 flex gap-2 items-start animate-in fade-in slide-in-from-left-4">
                            {insight.type === 'risk' && <AlertTriangle size={14} className="text-rose-400 shrink-0 mt-0.5" />}
                            {insight.type === 'success' && <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />}
                            {insight.type === 'neutral' && <Activity size={14} className="text-slate-400 shrink-0 mt-0.5" />}
                            <span className="text-slate-300 leading-relaxed">{insight.text}</span>
                        </div>
                    ))}
                 </div>
             </div>
        </section>

        {/* CENTER PANEL: KANBAN (6 Cols) */}
        <section className="col-span-12 lg:col-span-6 flex flex-col h-full pb-20">
             <div className="grid grid-cols-4 gap-3 h-full min-h-0">
                 <KanbanColumn title="Backlog" status="Backlog" tasks={state.tasks} dispatch={dispatch} />
                 <KanbanColumn title="In Progress" status="In Progress" tasks={state.tasks} dispatch={dispatch} />
                 <KanbanColumn title="Blocked" status="Blocked" tasks={state.tasks} dispatch={dispatch} />
                 <KanbanColumn title="Done" status="Done" tasks={state.tasks} dispatch={dispatch} />
             </div>
        </section>

        {/* RIGHT PANEL: DASHBOARD (3 Cols) */}
        <section className="col-span-12 lg:col-span-3 flex flex-col gap-6 overflow-y-auto pb-20">
            <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">KPI Intelligence</h2>
            
            {state.kpis.map(kpi => (
                <div key={kpi.id} className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 h-64 flex flex-col">
                    <div className="flex justify-between items-center mb-4">
                        <span className="text-xs font-medium text-slate-300">{kpi.title}</span>
                        <MoreHorizontal size={14} className="text-slate-600" />
                    </div>
                    <div className="flex-1 w-full min-h-0">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={kpi.data}>
                                <defs>
                                    <linearGradient id={`grad-${kpi.id}`} x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor={kpi.color} stopOpacity={0.3}/>
                                    <stop offset="95%" stopColor={kpi.color} stopOpacity={0}/>
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                                <XAxis dataKey="date" hide />
                                <YAxis hide domain={['auto', 'auto']} />
                                <Tooltip 
                                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '12px', borderRadius: '8px' }}
                                    itemStyle={{ color: '#e2e8f0' }}
                                />
                                <Area type="monotone" dataKey="value" stroke={kpi.color} fillOpacity={1} fill={`url(#grad-${kpi.id})`} strokeWidth={2} />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            ))}

            <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800">
                <div className="flex items-center gap-2 mb-3">
                   <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                   <h3 className="text-xs font-bold text-slate-400 uppercase">System Status</h3>
                </div>
                <div className="space-y-2">
                    <div className="flex justify-between text-xs">
                        <span className="text-slate-500">Execution Velocity</span>
                        <span className="text-emerald-400 font-mono">102%</span>
                    </div>
                    <div className="flex justify-between text-xs">
                        <span className="text-slate-500">Risk Factor</span>
                        <span className="text-amber-400 font-mono">Medium</span>
                    </div>
                    <div className="flex justify-between text-xs">
                        <span className="text-slate-500">Agent Uptime</span>
                        <span className="text-slate-300 font-mono">100%</span>
                    </div>
                </div>
            </div>

        </section>

      </main>

      {/* FLOATING AGENT BAR */}
      <AgentDock suggestions={state.suggestions} dispatch={dispatch} />

      {/* MODALS */}
      {state.modalOpen === 'meeting' && <MeetingModal onClose={() => dispatch({ type: 'SET_MODAL', payload: 'none' })} dispatch={dispatch} />}
      {state.modalOpen === 'csv' && <CSVModal onClose={() => dispatch({ type: 'SET_MODAL', payload: 'none' })} dispatch={dispatch} />}

    </div>
  );
};

const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<RunloomApp />);
}
