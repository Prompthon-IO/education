import { useRef, useState, type CSSProperties } from "react";
import { ArrowRight, ArrowLeftRight, Check, CircleHelp, Shapes, Trophy } from "lucide-react";
import { LearningSidebar } from "./LearningSidebar";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { makeColorRound, type BallColor, type Difficulty } from "./arena-training";
import { OrderTraining } from "./OrderTraining";
import "./arena.css";

const levels: { id: Difficulty; name: string; detail: string }[] = [
  { id: "easy", name: "简单", detail: "两种颜色 · 交替规律" },
  { id: "medium", name: "进阶", detail: "三种颜色 · 三拍规律" },
  { id: "hard", name: "挑战", detail: "四种颜色 · 四拍规律" }
];

export function Arena() {
  const [exercise, setExercise] = useState<"colors" | "order">("colors");
  const isColors = exercise === "colors";
  const title = isColors ? "Pattern" : "Ordering";
  return <TooltipProvider><SidebarProvider className="h-dvh min-h-0 overflow-hidden bg-background text-foreground">
    <LearningSidebar applications={[
      { id: "colors" as const, name: "Pattern", icon: <Shapes /> },
      { id: "order" as const, name: "Ordering", icon: <ArrowLeftRight /> }
    ]} activeId={exercise} onSelect={setExercise} />
    <SidebarInset className="h-dvh min-h-0 overflow-hidden">
      <header className="arena-shell-header"><SidebarTrigger aria-label="Toggle application navigation" /><div><strong>{title}</strong><span>Arena · {isColors ? "颜色规律训练" : "数字排序训练"}</span></div></header>
      <div className="arena-app"><main className="arena-main">
        <section id="arena-panel-colors" aria-label="Pattern training" hidden={!isColors}><ColorTraining /></section>
        <section id="arena-panel-order" aria-label="Ordering training" hidden={isColors}><OrderTraining /></section>
        <footer className="arena-footer"><span><span className="arena-footer-dot" /> 没有计时，慢慢来就好。</span><span>ARENA · LEARN THROUGH PLAY</span></footer>
      </main></div>
    </SidebarInset>
  </SidebarProvider></TooltipProvider>;
}

function Ball({ color, label, missing = false }: { color?: BallColor; label: string; missing?: boolean }) {
  return <span className={`arena-ball ${missing ? "is-missing" : ""}`} style={color ? { "--ball-color": color.hex } as CSSProperties : undefined} role="img" aria-label={label}>{missing ? "?" : null}</span>;
}

function ColorTraining() {
  const [difficulty, setDifficulty] = useState<Difficulty>("easy");
  const [round, setRound] = useState(() => makeColorRound("easy"));
  const [answer, setAnswer] = useState<BallColor | null>(null);
  const [feedback, setFeedback] = useState("");
  const [solved, setSolved] = useState(false);
  const [completed, setCompleted] = useState(0);
  const [question, setQuestion] = useState(1);
  const nextButton = useRef<HTMLButtonElement>(null);
  function nextRound(level = difficulty) {
    setRound(makeColorRound(level)); setAnswer(null); setFeedback(""); setSolved(false); setQuestion(value => value + 1);
  }
  function choose(color: BallColor) {
    if (solved) return;
    setAnswer(color);
    if (color.id === round.answer.id) {
      setSolved(true); setCompleted(value => value + 1); setFeedback("答对啦！你发现了颜色的规律。");
      nextButton.current?.focus();
    } else setFeedback("再观察一下前面重复的颜色，换一个试试。");
  }
  return <div className="arena-card">
    <div className="arena-card-heading"><div><div className="arena-eyebrow">LOOK · THINK · COMPLETE</div><h2>最后一颗，是什么颜色？</h2><p>找出小球排列的规律，给最后一颗球填上颜色。</p></div><div className="arena-stat"><Trophy size={18} /><strong>{completed}</strong><span>已完成</span></div></div>
    <div className="arena-settings"><span>选择难度</span><div className="arena-levels" role="group" aria-label="颜色训练难度">{levels.map(level => <button key={level.id} aria-pressed={difficulty === level.id} onClick={() => { setDifficulty(level.id); nextRound(level.id); }}>{level.name}</button>)}</div><span className="arena-level-detail">{levels.find(level => level.id === difficulty)?.detail}</span></div>
    <div className="arena-pattern-stage"><div className="arena-stage-meta"><span>找一找规律</span><span>ROUND {String(question).padStart(2, "0")}</span></div><div className="arena-ball-row" aria-label="小球颜色序列">{round.sequence.map((color, index) => <Ball key={index} color={color} label={`第 ${index + 1} 颗：${color.name}`} />)}<span className="arena-last-ball"><Ball color={solved ? answer! : undefined} missing={!solved} label={solved ? `最后一颗：${answer!.name}` : "最后一颗：待填颜色"} /><small>最后一颗</small></span></div><div className="arena-pattern-hint"><span /> 看看前面的颜色是怎样重复的 <span /></div></div>
    <div className="arena-answer-area"><h3>选一个颜色</h3><div className="arena-color-options">{round.options.map(color => <button key={color.id} aria-label={`选择${color.name}`} aria-pressed={answer?.id === color.id} disabled={solved} className={answer?.id === color.id ? solved ? "is-correct" : "is-retry" : ""} onClick={() => choose(color)}><Ball color={color} label={color.name} /><span>{color.name}</span>{solved && answer?.id === color.id && <Check size={17} />}</button>)}</div></div>
    <div className="arena-card-bottom"><div role="status" className={`arena-feedback ${solved ? "is-success" : ""}`}>{solved ? <Check size={18} /> : <CircleHelp size={18} />}<span>{feedback || "点一点颜色小球，试试你的发现。"}</span></div><button ref={nextButton} className="arena-primary" onClick={() => nextRound()}>{solved ? "下一题" : "换一题"}<ArrowRight size={17} /></button></div>
  </div>;
}
