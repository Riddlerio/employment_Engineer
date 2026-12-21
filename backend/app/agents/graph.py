from typing import TypedDict
from .assessor import DecisionVectorIn, run_competency_assessor
from .director import DirectorRequest, run_scenario_director


class CareerGraphState(TypedDict, total=False):
    tier: int
    decision_vector: dict[str, float]
    weak_concept_tags: dict[str, int]
    solved_ids: list[str]
    assessment: dict
    director_plan: dict


def _node_assess(state: CareerGraphState) -> CareerGraphState:
    vec = DecisionVectorIn(**state.get("decision_vector", {}))
    res = run_competency_assessor(vec)
    return {"assessment": res.model_dump()}


def _node_direct(state: CareerGraphState) -> CareerGraphState:
    req = DirectorRequest(
        tier=state.get("tier", 1),
        weak_concept_tags=state.get("weak_concept_tags", {}),
        solved_ids=state.get("solved_ids", []),
    )
    res = run_scenario_director(req)
    return {"director_plan": res.model_dump()}


def run_career_pipeline(initial_state: CareerGraphState) -> CareerGraphState:
    """
    Executes Assessor -> Director via LangGraph StateGraph when installed,
    falling back to deterministic sequential execution if langgraph is absent.
    """
    try:
        from langgraph.graph import END, START, StateGraph

        builder = StateGraph(CareerGraphState)
        builder.add_node("assess", _node_assess)
        builder.add_node("direct", _node_direct)
        builder.add_edge(START, "assess")
        builder.add_edge("assess", "direct")
        builder.add_edge("direct", END)
        compiled = builder.compile()
        return compiled.invoke(initial_state)
    except Exception:
        out: CareerGraphState = dict(initial_state)
        out.update(_node_assess(out))
        out.update(_node_direct(out))
        return out
