import express from "express";
import cors from "cors";

const app = express();
app.use(cors());
app.use(express.json());

const FUSEKI_QUERY_URL = "http://localhost:3030/MH/query"; 

const MH_PREFIX = "http://www.semanticweb.org/lenovo/ontologies/2025/10/untitled-ontology-26/";

function assertSymptomIds(ids) {
  if (!Array.isArray(ids)) throw new Error("symptoms must be array");
  for (const id of ids) {
    if (typeof id !== "string" || !/^[A-Za-z0-9_]+$/.test(id)) {
      throw new Error(`invalid symptom id: ${id}`);
    }
  }
}

async function sparqlSelect(query) {
  const body = new URLSearchParams({ query });

  const res = await fetch(FUSEKI_QUERY_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "Accept": "application/sparql-results+json"
    },
    body
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Fuseki error ${res.status}: ${text}`);
  }
  return res.json();
}
app.get("/", (_req, res) => {
  res.send("API is running. Try /api/symptoms");
});

app.get("/api/symptoms", async (_req, res) => {
  const query = `
PREFIX mh:   <http://www.semanticweb.org/lenovo/ontologies/2025/10/untitled-ontology-26/>
PREFIX rdf:  <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX owl:  <http://www.w3.org/2002/07/owl#>

SELECT
  ?id
  (COALESCE(?symLbl, ?symCmt, REPLACE(STR(?s), '^.*[/#]', '')) AS ?label)
  ?categoryId
  (COALESCE(?catLbl, ?catCmt, REPLACE(STR(?catRoot), '^.*[/#]', '')) AS ?categoryLabel)
WHERE {
  ?s a mh:Symptom .

  OPTIONAL { ?s rdfs:label ?symLbl }
  OPTIONAL { ?s rdfs:comment ?symCmt }

  ?s rdf:type ?cls .
  FILTER(isIRI(?cls) && ?cls != mh:Symptom && ?cls != owl:NamedIndividual)
  FILTER NOT EXISTS {
    ?s rdf:type ?other .
    FILTER(isIRI(?other) && ?other != mh:Symptom && ?other != owl:NamedIndividual && ?other != ?cls)
    ?other rdfs:subClassOf+ ?cls
  }

  ?cls rdfs:subClassOf* ?catRoot .
  ?catRoot rdfs:subClassOf mh:Symptom .
  FILTER(?catRoot != mh:Symptom)

  OPTIONAL {
    ?catRoot rdfs:label ?catLbl .
    FILTER(LANG(?catLbl) = "" || LANGMATCHES(LANG(?catLbl), "id"))
  }
  OPTIONAL {
    ?catRoot rdfs:comment ?catCmt .
    FILTER(LANG(?catCmt) = "" || LANGMATCHES(LANG(?catCmt), "id"))
  }

  BIND(REPLACE(STR(?s), '^.*[/#]', '') AS ?id)
  BIND(REPLACE(STR(?catRoot), '^.*[/#]', '') AS ?categoryId)
}
ORDER BY ?categoryLabel ?label
`;


  try {
    const json = await sparqlSelect(query);
    const rows = json.results.bindings.map(b => ({
      id: b.id.value,
      label: b.label.value,
      categoryId: b.categoryId.value,
      categoryLabel: b.categoryLabel.value,
    }));
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

const DURATION_MODE = "skip"; // "skip" | "zero"

function parseDuration(raw) {
  //(undefined / null / string kosong)
  if (raw === undefined || raw === null || raw === "") {
    return { provided: false, value: 0 };
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error("duration must be a number");
  return { provided: true, value: n };
}

app.post("/api/diagnose", async (req, res) => {
  try {
    const { symptoms, duration } = req.body || {};
assertSymptomIds(symptoms);

const values = symptoms.map(s => `<${MH_PREFIX}${s}>`).join(" ");

const { provided: durationProvided, value: dur } = parseDuration(duration);

const queryA = `
PREFIX mh:   <http://www.semanticweb.org/lenovo/ontologies/2025/10/untitled-ontology-26/>
PREFIX owl:  <http://www.w3.org/2002/07/owl#>
PREFIX rdf:  <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX xsd:  <http://www.w3.org/2001/XMLSchema#>
PREFIX swrl: <http://www.w3.org/2003/11/swrl#>

SELECT
  (REPLACE(STR(?cond), '^.*[/#]', '') AS ?condition)
  (xsd:integer(?minReq) AS ?minRequired)
  (COUNT(DISTINCT ?selSym) AS ?matched)
  (GROUP_CONCAT(DISTINCT REPLACE(STR(?selSym), '^.*[/#]', ''); separator='|') AS ?matchedSymptoms)
  (GROUP_CONCAT(DISTINCT REPLACE(STR(?therapy), '^.*[/#]', ''); separator='|') AS ?therapies)
  (GROUP_CONCAT(DISTINCT REPLACE(STR(?activity), '^.*[/#]', ''); separator='|') AS ?activities)
WHERE {
  VALUES ?selSym { ${values} }
  BIND(xsd:decimal(${dur}) AS ?dur)
  BIND(xsd:boolean(${durationProvided ? "true" : "false"}) AS ?durProvided)

  ?pw a owl:Class ;
      owl:equivalentClass ?eq .
  FILTER(STRSTARTS(REPLACE(STR(?pw), '^.*[/#]', ''), "PersonWith"))

  ?eq owl:intersectionOf ?list .
  ?list rdf:rest*/rdf:first ?rSym .
  ?rSym a owl:Restriction ;
        owl:onProperty mh:hasSymptomPerson ;
        owl:minQualifiedCardinality ?minReq ;
        owl:onClass ?requiredClass .

  ?selSym rdf:type ?symClass .
  FILTER(isIRI(?symClass))
  ?symClass rdfs:subClassOf* ?requiredClass .

   OPTIONAL {
    ?list rdf:rest*/rdf:first ?rDur .
    ?rDur a owl:Restriction ;
          owl:onProperty mh:hasDuration ;
          owl:someValuesFrom ?durRange .

    OPTIONAL { ?durRange owl:withRestrictions/rdf:rest*/rdf:first ?fMinEx . ?fMinEx xsd:minExclusive ?minExcl . }
    OPTIONAL { ?durRange owl:withRestrictions/rdf:rest*/rdf:first ?fMinIn . ?fMinIn xsd:minInclusive ?minIncl . }
    OPTIONAL { ?durRange owl:withRestrictions/rdf:rest*/rdf:first ?fMaxEx . ?fMaxEx xsd:maxExclusive ?maxExcl . }
    OPTIONAL { ?durRange owl:withRestrictions/rdf:rest*/rdf:first ?fMaxIn . ?fMaxIn xsd:maxInclusive ?maxIncl . }
  }

  FILTER(!BOUND(?minExcl) || ?dur >  xsd:decimal(?minExcl))
  FILTER(!BOUND(?minIncl) || ?dur >= xsd:decimal(?minIncl))
  FILTER(!BOUND(?maxExcl) || ?dur <  xsd:decimal(?maxExcl))
  FILTER(!BOUND(?maxIncl) || ?dur <= xsd:decimal(?maxIncl))
  FILTER(!BOUND(?rDur) || ?durProvided = true)

  OPTIONAL {
    ?imp a swrl:Imp ; swrl:body ?b ; swrl:head ?h .
    ?b rdf:rest*/rdf:first ?bAtom .
    ?bAtom a swrl:ClassAtom ; swrl:classPredicate ?pw .
    ?h rdf:rest*/rdf:first ?hAtomC .
    ?hAtomC a swrl:IndividualPropertyAtom ;
            swrl:propertyPredicate mh:hasCondition ;
            swrl:argument2 ?condSWRL .
  }

  OPTIONAL {
    ?imp a swrl:Imp ; swrl:body ?b ; swrl:head ?h .
    ?b rdf:rest*/rdf:first ?bAtom .
    ?bAtom a swrl:ClassAtom ; swrl:classPredicate ?pw .
    ?h rdf:rest*/rdf:first ?hAtomT .
    ?hAtomT a swrl:IndividualPropertyAtom ;
            swrl:propertyPredicate mh:suggestedTherapy ;
            swrl:argument2 ?therapy .
  }

  OPTIONAL {
    ?imp a swrl:Imp ; swrl:body ?b ; swrl:head ?h .
    ?b rdf:rest*/rdf:first ?bAtom .
    ?bAtom a swrl:ClassAtom ; swrl:classPredicate ?pw .
    ?h rdf:rest*/rdf:first ?hAtomA .
    ?hAtomA a swrl:IndividualPropertyAtom ;
            swrl:propertyPredicate mh:recommendedActivity ;
            swrl:argument2 ?activity .
  }

  BIND(
    COALESCE(
      ?condSWRL,
      IRI(CONCAT(STR(mh:), REPLACE(REPLACE(STR(?pw),'^.*[/#]',''),'^PersonWith','c_')))
    ) AS ?cond
  )
}
GROUP BY ?cond ?minReq
HAVING(COUNT(DISTINCT ?selSym) >= xsd:integer(?minReq))
`;

    const aJson = await sparqlSelect(queryA);

    function toArr(v) {
      if (!v) return [];
      return v.value ? String(v.value).split("|").filter(Boolean) : [];
    }

    // merge by condition
    const out = new Map();

    for (const row of aJson.results.bindings) {
      out.set(row.condition.value, {
        condition: row.condition.value,
        minRequired: Number(row.minRequired.value),
        matched: Number(row.matched.value),
        matchedSymptoms: toArr(row.matchedSymptoms),
        therapies: toArr(row.therapies),
        activities: toArr(row.activities),
        source: ["rule"]
      });
    }

    const results = Array.from(out.values())
      .map(r => ({ ...r, score: Math.min(100, Math.round((r.matched / Math.max(1, r.minRequired)) * 100)) }))
      .sort((x, y) => y.score - x.score);

    res.json({ duration: dur, selectedSymptoms: symptoms, results });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

app.listen(3001, () => {
  console.log("API running at http://localhost:3001");
});
