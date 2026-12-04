"""Build & evaluate the independently reviewed 24-query Phase 3D.1 benchmark + compact quantization test.

Relevance rubric applied to the manually inspected multi-ranker candidate pool:
  2  = Highly Relevant (direct adjudication of query provision/facts/doctrine)
  1  = Partially Relevant (same core doctrine/statute in distinct posture)
  0  = Irrelevant (off-topic or coincidental keyword overlap)
 -1  = Uncertain (ambiguous snippet; never forced positive/negative)
"""

from __future__ import annotations

import json
import math
import time
from pathlib import Path
from typing import Any

import numpy as np

from .config import ARTIFACTS_DIR, BM25_F16_MATRIX_PATH, BM25_MATRIX_PATH, PROV_MATRIX_PATH, PROV_VECTORIZER_PATH, TFIDF_VECTORIZER_PATH
from .filters import RetrievalFilters
from .ranking import VALID_RANKING_MODES
from .retriever import CaseRetriever


JUDGMENTS_PATH = Path(__file__).resolve().parent / "benchmark_v2_judgments.json"
EVAL_V2_REPORT_PATH = ARTIFACTS_DIR / "benchmark_v2_report.json"


# Manually reviewed relevance map built by inspecting all 322 candidate snippets in scratch/benchmark_24_pool.json
# and verifying full-text attributes for ambiguous records in scratch/verify_pooled_fulltext.py.
CURATED_JUDGMENTS: list[dict[str, Any]] = [
    {
        "query_id": "p01",
        "category": "legal_provision",
        "query": "Appeal against conviction under IPC Section 302.",
        "criteria": "Direct criminal appeal concerning conviction/sentence under IPC 302 murder (excludes civil service follow-up suits like 5235).",
        "grades": {
            "8993": [2, "Criminal murder appeal u/s 302 IPC"],
            "30894": [2, "Trial/appeal u/s 148/149 r/w 302 IPC murder"],
            "9100": [2, "Conviction u/s 302 IPC murder"],
            "20436": [2, "Conviction u/s 324 & 302/34 IPC fatal stabbing"],
            "5235": [0, "Civil second appeal over service consequence after 302 conviction"],
            "17476": [2, "Conspiracy & murder trial appeal (Ram Sanjiwan Singh)"],
            "41021": [2, "Reversal of Sessions/HC 302 IPC murder conviction"],
            "71": [-1, "Acquittal vs conviction appeal ambiguity in short snippet"],
            "7575": [2, "HC conviction u/s 302 IPC appealed to SC"],
            "41004": [2, "Conviction u/s 302 IPC & life imprisonment"],
            "6773": [2, "Trial 302 IPC / HC modification appeal"],
            "27522": [2, "Trial/appeal u/s 302/325/323/34 IPC"],
            "26011": [-1, "Eyewitness murder facts without explicit conviction-appeal header in snippet"],
            "2915": [2, "Prosecution/appeal u/s 302 & 302/34 IPC"],
            "7931": [-1, "Co-accused murder evidence; snippet unclear on 302 conviction posture"],
        },
    },
    {
        "query_id": "p02",
        "category": "legal_provision",
        "query": "Anticipatory bail under Section 438 CrPC.",
        "criteria": "Substantive adjudication of pre-arrest anticipatory bail under CrPC Section 438.",
        "grades": {
            "23370": [2, "Grant/conditions of anticipatory bail u/s 438 CrPC"],
            "15645": [2, "Maintainability of Sec 438 CrPC with SC/ST Act"],
            "12429": [2, "Deposit condition in Sec 438 CrPC anticipatory bail"],
            "29724": [2, "Constitution Bench duration of Sec 438 CrPC protection (Sushila Aggarwal)"],
            "23236": [2, "HC grant of Sec 438 CrPC challenged"],
            "25270": [2, "Rejection of Sec 438 CrPC anticipatory bail"],
            "40656": [2, "Balchand Jain landmark interplay of DIR Rule 184 & Sec 438 CrPC"],
            "22584": [2, "Appeal against Bombay HC grant of Sec 438 CrPC bail"],
            "17914": [2, "Grant of Sec 438 CrPC bail in complaint case"],
            "25811": [2, "Condition imposed on Sec 438 CrPC anticipatory bail"],
            "6223": [2, "Dolat Ram cancellation principles for Sec 438 anticipatory bail"],
            "17801": [2, "Dolat Ram near-duplicate copy covering Sec 438 bail"],
            "35520": [2, "Sec 438 CrPC bail application before Sessions/HC"],
            "26767": [1, "Cancellation of bail (snippet mentions bail cancellation generally)"],
            "4435": [1, "Bail cancellation grounds generally; Sec 439 posture"],
        },
    },
    {
        "query_id": "p03",
        "category": "legal_provision",
        "query": "Cheque dishonour complaint under Section 138 Negotiable Instruments Act.",
        "criteria": "Complaint/quashing/jurisdiction under Section 138 NI Act.",
        "grades": {
            "31640": [2, "Limitation notice u/s 138(b) NI Act"],
            "32900": [2, "Dishonour complaints u/s 138 NI Act"],
            "23030": [2, "Guarantor liability u/s 138 NI Act"],
            "30584": [2, "Quashing of Sec 138 NI Act complaint"],
            "32715": [2, "Veera Exports Sec 138 NI Act (near-duplicate file)"],
            "39457": [2, "Territorial jurisdiction u/s 138 NI Act"],
            "6409": [2, "Quashing complaint u/s 138 NI Act"],
            "23253": [2, "Pendency/compounding of Sec 138 NI Act proceeding"],
            "37894": [2, "Settlement/withdrawal u/s 138 NI Act"],
            "22868": [2, "Refusal to quash Sec 138 complaint"],
            "41179": [2, "Compounding Sec 138 NI Act complaint"],
            "27485": [2, "Revision quashing Sec 138 NI Act complaints"],
            "35333": [2, "CJM complaint u/s 138 NI Act"],
            "32714": [2, "Quashing Sec 138 NI Act complaint"],
            "32826": [2, "Modi Cements stop-payment Sec 138 NI Act"],
        },
    },
    {
        "query_id": "p04",
        "category": "legal_provision",
        "query": "Dismissal from public service protection under Article 311.",
        "criteria": "Constitutional protection against dismissal/removal of civil servants under Article 311.",
        "grades": {
            "19903": [2, "Dismissal without inquiry under Art 311(2)(c)"],
            "29828": [2, "Probationer protection under Art 311(2)"],
            "3269": [2, "Reasonable opportunity & dismissal under Art 311(2)"],
            "1545": [2, "Jaswant Singh Art 311(2)(b) dispensing with enquiry"],
            "32705": [2, "Removal under Art 311(2)(b) proviso"],
            "14787": [2, "Dismissal by subordinate authority violating Art 311(1)"],
            "13847": [2, "Governor satisfaction dismissal under Art 311(2)(c)"],
            "20100": [2, "Removal under Art 311(2)(b)"],
            "13712": [2, "Scope of Art 311(1) dismissal power"],
            "8017": [1, "Suspension order distinguished from dismissal under Art 311"],
            "33534": [2, "Tulsiram Patel landmark Constitution Bench on Art 311"],
        },
    },
    {
        "query_id": "p05",
        "category": "legal_provision",
        "query": "Special leave petition under Article 136 Constitution of India.",
        "criteria": "Substantive invocation or scope of Supreme Court special leave jurisdiction under Article 136.",
        "grades": {
            "27888": [2, "Direct SLP maintainability/order u/Art 136"],
            "10299": [2, "Scope of Art 136 discretionary jurisdiction"],
            "20680": [2, "Petition u/Art 136 seeking leave to appeal"],
            "40186": [2, "SLP u/Art 136 against HC judgment"],
            "21963": [2, "Whether Arbitration Sec 11 order amenable u/Art 136"],
            "13644": [2, "Kunhayammed doctrine on Art 136 dismissal & merger"],
            "29301": [2, "Direct SLP petition u/Art 136"],
            "22728": [2, "Meaning of Tribunal under Art 136"],
            "15336": [2, "Refusal to interfere u/Art 136"],
            "6742": [2, "SLP u/Art 136 against HC ITAT reference refusal"],
            "33877": [-1, "Mentions SLP in bunch without explicit Art 136 scope in text"],
            "9795": [1, "Antulay criminal writ/SLP (primarily Art 32/21 speedy trial)"],
            "15638": [0, "Art 32 criminal writ; lacks Art 136/SLP"],
            "23071": [0, "Amicus/legal aid procedural order; lacks Art 136"],
        },
    },
    {
        "query_id": "p06",
        "category": "legal_provision",
        "query": "Search and seizure safeguards under Section 50 NDPS Act.",
        "criteria": "Compliance and mandatory safeguards during personal search under Section 50 NDPS Act, 1985.",
        "grades": {
            "21173": [2, "Non-compliance with Sec 50 NDPS personal search"],
            "23927": [1, "NDPS possession sentence; snippet doesn't isolate Sec 50 vs general NDPS"],
            "25423": [1, "Near-duplicate T. Hamza NDPS appeal"],
            "28805": [2, "Acquittal for non-compliance with Sec 42 & Sec 50 NDPS"],
            "34861": [1, "Counter affidavit notes Sec 50 not challenged (mainly Sec 42)"],
            "11839": [2, "Divergence of benches on ambit of Sec 50 NDPS"],
            "17700": [-1, "Poppy husk recovery sampling; Sec 50 unclear from snippet"],
            "1079": [2, "Balbir Singh landmark ruling on Sec 41/42/50 NDPS"],
            "16363": [2, "Holding on mandatory requirement of Sec 50 NDPS"],
            "15268": [2, "Direct question of law on Sec 50 NDPS compliance"],
            "24668": [2, "Violation of Sec 42 & Sec 50 NDPS"],
            "24616": [2, "Challenge to conviction for non-compliance with Sec 50 NDPS"],
            "24528": [2, "Near-duplicate Ahmed v Gujarat Sec 50 NDPS"],
        },
    },
    {
        "query_id": "f01",
        "category": "factual_scenario",
        "query": "Property dispute involving inheritance rights.",
        "criteria": "Dispute over succession, heirship, share in estate/ancestral property by inheritance.",
        "grades": {
            "38100": [2, "Rival claims for inheritance to son's property"],
            "26557": [2, "Family property inheritance claim"],
            "22138": [2, "Inheritance of female Hindu bhumidhar property"],
            "839": [2, "Mohammedan law inheritance expectancy doctrine"],
            "8073": [2, "Customary inheritance exclusion of sister in ancestral land"],
            "581": [2, "Settlement/dispute over inheritance of estate"],
            "16153": [2, "Daughter's claim under inheritance/will"],
            "29469": [2, "Natural heirs claiming property by inheritance"],
            "24211": [1, "Section 14(1) HSA Explanation citing inheritance wording"],
            "18809": [1, "Section 14(1) HSA statutory explanation"],
            "32874": [1, "Section 14(1) HSA female property acquisition scope"],
            "42114": [1, "Section 14(1) HSA statutory interpretation"],
            "8566": [2, "Widows' partition & succession rights over family property"],
        },
    },
    {
        "query_id": "f02",
        "category": "factual_scenario",
        "query": "Bail application involving financial fraud.",
        "criteria": "Regular/anticipatory bail adjudicated in cheating, embezzlement, banking/financial fraud (420/406/409/fraud); non-financial murder/dowry bail marked 0.",
        "grades": {
            "33836": [2, "Bail challenge in bank/financial fraud crore-rupee case"],
            "37155": [-1, "Sec 438 CrPC dismissal; underlying fraud offence unverified"],
            "15191": [2, "Second bail application in 420 IPC embezzlement/bank fraud"],
            "8034": [-1, "Sec 438 CrPC dismissal; offence details not confirmed as financial fraud"],
            "35208": [0, "Bail in Sec 302 murder & 395 dacoity (non-financial)"],
            "16704": [2, "Sec 438 anticipatory bail in fraud prosecution"],
            "25015": [2, "Bail order involving Centrum Financial Services 420/406/409"],
            "2559": [2, "Bail dismissal in 420/406/409 crore commercial cheating"],
            "11970": [2, "Bail rejection in 420/406/409 financial cheating case"],
            "38374": [2, "Bail appeal in 420/406 IPC cheating prosecution"],
            "6223": [0, "Dolat Ram dowry death Sec 304B bail (not financial fraud)"],
            "17801": [0, "Dolat Ram dowry death bail duplicate (not financial fraud)"],
            "26767": [1, "Bail cancellation involving Sec 406 breach of trust"],
            "35520": [2, "Sec 438 bail involving Sec 420/409 bank embezzlement"],
            "4435": [1, "Bail cancellation mentioning 420/439"],
        },
    },
    {
        "query_id": "f03",
        "category": "factual_scenario",
        "query": "Dispute involving breach of contract.",
        "criteria": "Civil/arbitral/public-works dispute adjudicating contract breach, forfeiture, or contractual damages (excludes tax classification of award unless centered on breach).",
        "grades": {
            "43229": [2, "Suit for damages for breach of contract"],
            "41079": [2, "Quantum of damages for breach of contract (Sec 73)"],
            "20455": [2, "Suit notice & admission of breach of contract"],
            "15398": [1, "Income Tax Sec 43(5) whether breach damages are speculative"],
            "42757": [2, "Breach of contract damages assessment u/s 73 Contract Act"],
            "4509": [2, "PWD termination of contract & security deposit forfeiture"],
            "31733": [2, "Maula Bux landmark Sec 74 Contract Act earnest money forfeiture"],
            "25765": [1, "Art 226 writ maintainability in contractual disputes"],
            "7139": [2, "Damages claim for breach of contract u/s 73"],
            "14194": [1, "Writ maintainability for alleged breach of contract"],
            "36343": [2, "Contract cancellation & security forfeiture u/s 74"],
            "2850": [1, "Works contract dispute agreement terms"],
            "29364": [2, "Recovery of contractual breach damages"],
            "38615": [2, "Works contract breach & damages"],
            "9041": [0, "Sales Tax distinction between works contract and sale of goods"],
        },
    },
    {
        "query_id": "f04",
        "category": "factual_scenario",
        "query": "Motor accident death compensation multiplier for deceased breadwinner.",
        "criteria": "Fatal motor vehicle accident claim calculating dependency multiplier & compensation.",
        "grades": {
            "18356": [2, "Enhancement of fatal motorcycle accident compensation"],
            "33077": [2, "Selection of multiplier (16 vs 18) for 26-yr deceased"],
            "7627": [2, "Fatal motor accident claim appeal"],
            "28490": [2, "MV Act 1988 compensation appeal"],
            "37322": [2, "MACT award enhancement challenge"],
            "10325": [2, "Mother's compensation for 22-yr son killed in motor accident"],
            "29658": [2, "MACT fatal accident insurer award appeal"],
            "42904": [2, "MACT compensation enhancement appeal"],
            "38877": [1, "Permanent leg amputation injury multiplier 18 (non-fatal)"],
            "23150": [2, "MACT death compensation claim for deceased brother"],
            "35433": [2, "MACT fatal motor accident claim confirmation"],
            "20796": [2, "Fatal child road accident compensation claim"],
            "9966": [2, "Sec 166 MV Act MACT claim petition appeal"],
        },
    },
    {
        "query_id": "f05",
        "category": "factual_scenario",
        "query": "Employee reinstated with back wages after illegal retrenchment.",
        "criteria": "Labour/industrial termination violating retrenchment notice/Sec 25F leading to reinstatement & back wages adjudication.",
        "grades": {
            "38711": [2, "Termination violating Sec 2(s)/6N UP ID Act retrenchment"],
            "42582": [2, "Vikramaditya Pandey illegal retrenchment reinstatement"],
            "37371": [2, "Subsequent retrenchment referred to Labour Court"],
            "6890": [2, "Violation of Sec 25F retrenchment: reinstatement vs back wages"],
            "16425": [2, "Illegal termination without Sec 25F retrenchment compensation"],
            "27585": [2, "Public body workman retrenchment compliance"],
            "13841": [2, "Reinstatement ordered but back wages denied improperly"],
            "14483": [2, "Reinstated driver dispute strictly on back wages payment"],
            "42846": [2, "Modification to 60% back wages upon reinstatement"],
            "24490": [2, "Termination without retrenchment compensation/notice"],
            "37110": [2, "ID Act demand for reinstatement with full back wages"],
            "11965": [2, "Labour Court award of reinstatement & full back wages"],
            "32910": [2, "Compensation/wages back to date of reinstatement"],
        },
    },
    {
        "query_id": "f06",
        "category": "factual_scenario",
        "query": "Landlord seeks eviction of commercial tenant for personal business need.",
        "criteria": "Rent Control eviction for landlord's bona fide requirement of non-residential/shop/business premises.",
        "grades": {
            "17809": [2, "Eviction suit for landlord personal/business occupation"],
            "24678": [2, "AP Rent Control Sec 10(3) non-residential business eviction"],
            "17223": [2, "Hasmat Rai Sec 12(1)(f) bona fide non-residential eviction"],
            "22451": [2, "Davis v Sebastian shop bona fide need for proposed business"],
            "908": [2, "Rent Controller eviction of tenant from ground floor shop"],
            "27637": [2, "Eviction order from commercial shop premises"],
            "22690": [1, "Eviction from factory premises for structural damage (not personal need)"],
            "37412": [1, "Tenant eviction affirmed; personal business ground unconfirmed"],
            "40395": [2, "Karnataka Rent Control Sec 21(1)(h) shop eviction"],
            "41875": [2, "Bona fide requirement eviction of commercial/residential floors"],
            "21565": [2, "TN Rent Control Sec 10(3)(a)(iii) non-residential eviction"],
            "1124": [1, "Rent Control eviction (bona fide need present; commercial unconfirmed)"],
            "6330": [1, "Eviction against firm tenant (grounds unclear in short snippet)"],
        },
    },
    {
        "query_id": "s01",
        "category": "paraphrased_concept",
        "query": "Matrimonial cruelty and unlawful dowry demand causing wife suicide.",
        "criteria": "Criminal prosecution u/s 498A / 304B / 306 IPC for dowry harassment/death/suicide (excludes husband's civil divorce appeal 34249).",
        "grades": {
            "29451": [2, "Criminal appeal u/s 498A/304B IPC dowry death"],
            "38991": [2, "Conviction u/s 498A & 304B IPC dowry death"],
            "6824": [2, "Conviction u/s 304B/498A/201 IPC dowry death"],
            "5793": [2, "Charges u/s 304B & 498A IPC"],
            "29188": [2, "Dowry death meaning u/s 304B IPC"],
            "10204": [2, "Conviction u/s 304B, 498A IPC & Dowry Prohibition Act"],
            "26942": [2, "Satbir Singh landmark 304B/498A dowry death analysis"],
            "27455": [2, "Sec 304B/306 abetment/dowry suicide appeal"],
            "29963": [2, "Charges u/s 498A/304B IPC"],
            "15912": [2, "Conviction u/s 304B & 498A IPC"],
            "34249": [0, "Husband civil divorce appeal claiming false dowry threat"],
            "40199": [2, "Guilty u/s 498A/304B dowry death"],
            "23947": [2, "Kaliyaperumal Sec 304B & 498A dowry death"],
            "20357": [2, "Hira Lal landmark 304B & 498A dowry cruelty"],
            "38703": [2, "Bride burnt after dowry harassment u/s 304B/498A IPC"],
        },
    },
    {
        "query_id": "s02",
        "category": "paraphrased_concept",
        "query": "Preventive detention without trial infringing fundamental liberty rights.",
        "criteria": "Constitutional challenge/habeas corpus against preventive detention orders (COFEPOSA, MISA, NSA, PSA, Art 21/22(5)).",
        "grades": {
            "9310": [2, "MISA Sec 3 preventive detention challenge"],
            "29255": [2, "Preventive detention order challenge"],
            "13546": [2, "Goondas Act preventive detention challenge"],
            "348": [2, "Francis Coralie Mullin landmark Art 21/preventive detention"],
            "24727": [2, "COFEPOSA preventive detention challenge"],
            "35151": [2, "Constitutional challenge to Maharashtra Preventive Detention Act"],
            "13045": [2, "Art 32 habeas petitions under Preventive Detention Act"],
            "36904": [2, "Art 32 illegal detention habeas petition"],
            "36089": [2, "J&K Public Safety Act preventive detention delay in grounds"],
            "30923": [2, "Art 22(5) safeguards in preventive detention"],
            "14951": [2, "Detention grounds compliance"],
            "11919": [2, "Preventive detention smuggling challenge u/Art 226"],
            "37789": [2, "COFEPOSA habeas corpus petition"],
        },
    },
    {
        "query_id": "s03",
        "category": "paraphrased_concept",
        "query": "Adverse possession uninterrupted hostile claim for twelve years over agricultural land.",
        "criteria": "Civil title claim or defence of adverse possession (Limitation Act 12 years / hostile nec vi nec clam nec precario).",
        "grades": {
            "43489": [2, "Adverse possession over agricultural lands (12 yrs/hostile)"],
            "10384": [2, "Trial issue of perfecting title by adverse possession"],
            "18376": [2, "Hemaji Waghaji landmark adverse possession over agricultural land"],
            "25155": [2, "Claim of ownership over >12 yrs adverse possession"],
            "36613": [2, "Adverse possession plea over granted land"],
            "36050": [2, "Continuous undisturbed >30 yr adverse possession plea"],
            "33392": [0, "Land acquisition survey limitation case; no adverse possession"],
            "38262": [0, "MP Abolition of Proprietary Rights home farm succession (no adverse possession)"],
            "19593": [2, "Jurisdiction & admission defect in 12-yr adverse possession plea"],
            "32061": [2, "Whether permissive/non-hostile possession became adverse"],
            "23891": [2, "Zamindari Abolition Act 40-yr adverse possession claim"],
        },
    },
    {
        "query_id": "s04",
        "category": "paraphrased_concept",
        "query": "Compensation for custodial torture and death of detainee by police.",
        "criteria": "Public-law compensation or prosecution for police custodial torture/death (excludes unrelated railway death claims or sentencing length).",
        "grades": {
            "15599": [2, "Art 32 writ for Noida police custodial torture & death"],
            "37208": [2, "D.K. Basu landmark custodial violence/death safeguards"],
            "16290": [2, "Police custodial violence violating D.K. Basu guidelines"],
            "27862": [2, "Art 32 writ for custodial torture & illegal police detention"],
            "21261": [0, "Criminal sentencing ('custodial sentence reduced to 8 years'); off-topic"],
            "30129": [2, "Custodial death evidence & compensation review"],
            "31268": [2, "Arvinder Singh Bagga compensation for illegal police detention/humiliation"],
            "17808": [2, "Compensation to heirs of custodial/police death victim"],
            "9060": [2, "Kashmeri Devi police custodial death investigation"],
            "40064": [2, "Rs 50,000 compensation awarded for custodial death"],
            "37045": [2, "Habeas writ seeking compensation if detainee killed in police custody"],
            "32160": [0, "Railway Claims Tribunal accident compensation; completely off-topic"],
        },
    },
    {
        "query_id": "s05",
        "category": "paraphrased_concept",
        "query": "Accused statement before death implicating assailants recorded by doctor or magistrate.",
        "criteria": "Evidentiary reliability of dying declarations recorded by doctor/magistrate (Sec 32 Evidence Act) — excludes TIP/committal statements.",
        "grades": {
            "15988": [2, "Dying declaration recorded by medical officer implicating accused"],
            "1053": [2, "Four dying declarations recorded before death"],
            "35738": [2, "Muhim Barkataki Sec 32 Evidence Act dying declaration conviction"],
            "13839": [2, "Dying declaration recorded in hospital with thumb impression"],
            "13834": [2, "Dying declaration recorded by trainee magistrate in hospital"],
            "2815": [2, "Multiple variable dying declarations reliability"],
            "16980": [0, "Eyewitness PW2 committal magistrate statement; no dying declaration"],
            "3663": [0, "Test identification parade before magistrate; no dying declaration"],
            "15262": [2, "Dying declarations recorded by doctor and magistrate in burn death"],
            "25032": [2, "Doctor evidence & dying declaration assessment"],
            "41685": [2, "Burn victim dying declaration recorded by judicial officer & doctor"],
            "9932": [2, "Dying declarations recorded by SI & Tehsildar"],
        },
    },
    {
        "query_id": "s06",
        "category": "paraphrased_concept",
        "query": "Taxable capital receipt versus revenue receipt in business income assessment.",
        "criteria": "Income Tax adjudication distinguishing non-taxable capital receipt from taxable revenue receipt.",
        "grades": {
            "7616": [2, "Non-compete fee: capital receipt vs revenue receipt"],
            "11518": [2, "Shareholder capital asset compensation: capital receipt"],
            "24799": [2, "Hotel receiver payment: capital vs revenue receipt"],
            "6803": [2, "Manna Ramji loss compensation: capital vs revenue receipts"],
            "14356": [2, "NCDC central grant taxable status: capital vs revenue receipts"],
            "18794": [2, "Tribunal/Court finding on revenue vs capital receipt"],
            "18339": [2, "Destruction of source of income: capital vs revenue receipt"],
            "4957": [-1, "Speculative vs non-speculative profits; capital receipt unclear"],
            "28708": [1, "Rajasthan Warehousing Sec 256 IT Act deduction/taxability"],
            "27340": [1, "Duplicate Rajasthan Warehousing IT Act reference"],
            "6508": [-1, "IT Act 1922 Sec 66(1) reference; capital/revenue issue unverified"],
            "39596": [1, "Bank securities interest income tax assessment"],
        },
    },
    {
        "query_id": "d01",
        "category": "doctrinal_complex",
        "query": "Setting aside domestic arbitral award for patent illegality against public policy.",
        "criteria": "Challenge under Sec 34 Arbitration & Conciliation Act 1996 (patent illegality / public policy of India) on domestic award.",
        "grades": {
            "28533": [2, "Scope of Sec 34 A&C Act 1996 setting aside arbitral award"],
            "12804": [2, "Sec 34 patent illegality/public policy challenge"],
            "27749": [2, "Delhi Airport Metro Express landmark Sec 34 patent illegality"],
            "9070": [2, "Sec 34 public policy / patent illegality arbitral review"],
            "39755": [1, "Sec 48 foreign GAFTA arbitral award public policy (international, not domestic Sec 34)"],
            "26162": [2, "Sec 34 A&C Act patent illegality & public policy"],
            "1360": [2, "Sec 34(2) grounds for setting aside arbitral award"],
            "27896": [1, "Sec 34 A&C Act 1996 procedural challenge"],
            "40202": [2, "Sec 34 public policy scope in setting aside award"],
            "29073": [1, "Arbitration Act 1940 unreasoned award set aside (pre-1996)"],
            "10390": [0, "Pre-1996 arbitration appeal; lacks Sec 34 patent illegality"],
            "16988": [1, "Arbitration Act 1940 Sec 14-30 challenge (pre-1996)"],
            "1173": [-1, "1996 Act dispute; Sec 34 grounds unconfirmed"],
        },
    },
    {
        "query_id": "d02",
        "category": "doctrinal_complex",
        "query": "Vicarious liability of company directors in corporate cheque bounce prosecution.",
        "criteria": "Section 141 r/w Section 138 NI Act vicarious criminal liability of company directors ('in charge of and responsible').",
        "grades": {
            "12135": [2, "Direct Sec 141 NI Act director liability analysis"],
            "35644": [2, "Adequacy of complaint averments u/s 141 NI Act"],
            "26049": [2, "Quashing Sec 138/141 NI Act director prosecution"],
            "33775": [2, "Gunmala Sales landmark on bald assertions u/s 138/141 NI Act"],
            "28228": [2, "Sec 138/141 NI Act director liability precedents"],
            "32699": [2, "Reference on interpretation of Sec 138 & 141 NI Act"],
            "16517": [2, "Director complaint u/s 138 r/w 141 NI Act"],
            "16944": [2, "Applies SMS Pharmaceuticals v Neeta Bhalla on Sec 141"],
            "13816": [2, "Whether allegations satisfy Sec 141 NI Act"],
            "34902": [2, "Company as principal offender & directors deemed liable u/s 141"],
            "36073": [2, "Quashing 18 complaints u/s 138 r/w 141 NI Act"],
        },
    },
    {
        "query_id": "d03",
        "category": "doctrinal_complex",
        "query": "Quashing criminal FIR where dispute is purely civil commercial breach.",
        "criteria": "Sec 482 CrPC quashing of cheating/breach-of-trust FIRs arising from commercial/civil transactions.",
        "grades": {
            "1778": [2, "Sec 482 CrPC quashing commercial dispute FIR"],
            "38573": [2, "Quashing Sec 406/420 FIR claimed purely civil"],
            "20848": [2, "Sec 482 quashing civil/commercial breach FIR"],
            "26377": [2, "Sec 482 quashing commercial cheating/breach complaint"],
            "35036": [2, "Rajesh Bajaj landmark Art 226/482 quashing commercial cheating"],
            "26069": [2, "Trisuns Chemical Sec 482 quashing in commercial breach"],
            "37272": [2, "Medchl Chemicals Sec 482 commercial fraud vs civil breach"],
            "43168": [1, "Sec 482 quashing dismissal in criminal breach of trust"],
            "24615": [2, "Rajesh Bajaj near-duplicate commercial cheating 482"],
            "5323": [2, "Sec 482 quashing 406/420 civil breach FIR"],
            "35992": [2, "Sec 482 refusal to quash commercial breach FIR"],
            "17540": [2, "Sec 482 quashing civil/cheating complaint"],
            "30575": [2, "Sec 482 quashing civil/420 proceedings"],
            "6166": [1, "Sec 482 quashing by compromise in commercial matter"],
            "10534": [2, "Sec 482 quashing commercial breach criminal case"],
        },
    },
    {
        "query_id": "d04",
        "category": "doctrinal_complex",
        "query": "Quantum of maintenance awarded to divorced wife unable to support herself.",
        "criteria": "Section 125 CrPC (or Muslim Women Act interplay) maintenance entitlement/quantum for divorced/estranged wife.",
        "grades": {
            "22860": [2, "Scope of Sec 125 CrPC maintenance & quantum"],
            "29366": [2, "Interim maintenance quantum u/s 125 CrPC"],
            "30314": [2, "Rana Nahid Sec 125 CrPC vs Muslim Women Act 1986 maintenance"],
            "42342": [2, "Sec 125 CrPC wife unable to maintain herself"],
            "36517": [2, "Danial Latifi Constitution Bench on divorced Muslim woman maintenance"],
            "38816": [2, "Begum Subanu Sec 125 CrPC maintenance right"],
            "29979": [2, "Sec 125 CrPC maintenance appeal for wife"],
            "14791": [2, "Sec 125 CrPC divorced wife maintenance"],
            "570": [2, "Muslim divorced wife maintenance unable to maintain herself"],
            "29194": [2, "Near-duplicate Wakf Board Muslim divorced wife maintenance"],
            "37553": [2, "Sec 125 CrPC Rs 1500/m maintenance quantum appeal"],
            "7542": [2, "Sec 125 CrPC maintenance quantum Rs 350/m appeal"],
            "38893": [2, "Interim maintenance quantum Rs 6000/m u/s 125 CrPC"],
            "23984": [1, "Sec 125 CrPC & Sec 26 HMA child/wife maintenance"],
            "23551": [2, "Family Court Sec 125 CrPC divorced wife maintenance"],
        },
    },
    {
        "query_id": "d05",
        "category": "doctrinal_complex",
        "query": "Compulsory acquisition of private land solatium and enhanced market value.",
        "criteria": "Land Acquisition Act compensation enhancement, market value determination, and Sec 23(2) solatium/interest.",
        "grades": {
            "36021": [2, "Sec 23(2) Land Acquisition Act mandatory solatium"],
            "3451": [2, "15% solatium & market value compensation per acre"],
            "30801": [2, "Entitlement to Sec 23(2), 28, 23(1A) solatium & interest"],
            "22561": [2, "Statutory right to solatium & interest on acquired land"],
            "2719": [2, "J&K Acquisition Act entitlement to solatium & interest"],
            "6846": [2, "Solatium & interest under National Highways Act vs LAA 1894"],
            "680": [2, "Lack of 15% solatium under statutory acquisition challenge"],
            "43470": [2, "Arbitrator enhanced compensation with solatium & interest"],
            "19355": [2, "Enhanced acquisition compensation with 15% solatium"],
            "17215": [2, "Sher Singh 30% solatium & statutory interest"],
            "10948": [2, "Sec 4(1) LAA 1894 compulsory acquisition market value"],
            "15548": [2, "15% solatium & market value appeal"],
            "35846": [2, "Sec 4(1) LAA 1894 compensation"],
            "18786": [2, "Sec 4(1) LAA 1894 market value compensation"],
            "1354": [2, "Sec 4(1) LAA 1894 land acquisition market value"],
        },
    },
    {
        "query_id": "d06",
        "category": "doctrinal_complex",
        "query": "Blacklist order against government contractor violating audi alteram partem natural justice.",
        "criteria": "Direct natural-justice / audi alteram partem challenge: 2 = government contractor blacklisting, 1 = other administrative/disciplinary audi alteram partem.",
        "grades": {
            "7454": [2, "Grosons Pharmaceuticals government blacklisting & show-cause notice"],
            "39452": [1, "Student admission cancellation violating natural justice (audi alteram partem)"],
            "11779": [1, "Administrative takeover audi alteram partem precedent"],
            "33534": [1, "Tulsiram Patel natural justice exclusion u/Art 311(2) second proviso"],
            "18884": [1, "S.L. Kapoor landmark municipal supersession audi alteram partem"],
            "33648": [1, "Natural justice implicit in Income Tax Sec 142(2A) special audit"],
            "33865": [0, "Limitation bar + disciplinary vigilance report supply"],
            "41914": [1, "Audi alteram partem hearing violation in service"],
            "30522": [1, "Principles of natural justice in censure penalty"],
            "18187": [1, "Denial of legal counsel in disciplinary inquiry natural justice"],
            "38944": [1, "Mohd Ramzan Khan enquiry report supply natural justice"],
            "746": [1, "Enquiry report furnishing under natural justice"],
            "15142": [1, "Haryana Financial Corp non-supply of enquiry report natural justice"],
        },
    },
]


def dcg_at_k(rels: list[int], k: int = 10) -> float:
    return sum((2 ** r - 1) / math.log2(idx + 2) for idx, r in enumerate(rels[:k]) if r > 0)


def evaluate_v2(artifacts_dir: Path | str = ARTIFACTS_DIR) -> dict[str, Any]:
    out_dir = Path(artifacts_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    JUDGMENTS_PATH.write_text(json.dumps(CURATED_JUDGMENTS, indent=2), encoding="utf-8")

    retriever = CaseRetriever(out_dir)
    modes_to_eval = ("bm25_prov", "bm25") if retriever.compact_mode else VALID_RANKING_MODES

    mode_reports: dict[str, Any] = {}
    for mode in modes_to_eval:
        cat_buckets: dict[str, dict[str, list[float]]] = {}
        all_p5_rel: list[float] = []
        all_p5_strict: list[float] = []
        all_r10: list[float] = []
        all_mrr: list[float] = []
        all_ndcg: list[float] = []
        all_cov: list[float] = []
        all_uncertain: list[int] = []
        all_lat: list[float] = []
        per_q: list[dict[str, Any]] = []

        for q in CURATED_JUDGMENTS:
            qid = q["query_id"]
            qcat = q["category"]
            grades_map = {int(k): int(v[0]) for k, v in q["grades"].items()}
            positive_pool = {did for did, g in grades_map.items() if g >= 1}

            resp = retriever.search(q["query"], top_k=10, mode=mode)
            all_lat.append(resp["latency_ms"])

            top_ids = [r["doc_id"] for r in resp["results"]]
            # Map retrieved IDs; unseen outside reviewed pool treated as unjudged (-2 -> 0 rel for conservative metric)
            raw_grades = [grades_map.get(did, 0) for did in top_ids]
            uncertain_cnt = sum(1 for g in raw_grades if g == -1)
            rel_binary = [1 if g >= 1 else 0 for g in raw_grades]
            strict_binary = [1 if g == 2 else 0 for g in raw_grades]
            gain_grades = [max(0, g) for g in raw_grades]

            p5 = sum(rel_binary[:5]) / 5.0
            p5_strict = sum(strict_binary[:5]) / 5.0
            r10 = sum(rel_binary) / max(1, len(positive_pool))
            first_hit = next((i + 1 for i, b in enumerate(rel_binary) if b == 1), None)
            mrr = (1.0 / first_hit) if first_hit is not None else 0.0
            ideal_gains = sorted([max(0, g) for g in grades_map.values() if g > 0], reverse=True)
            idcg = dcg_at_k(ideal_gains, k=10)
            ndcg = (dcg_at_k(gain_grades, k=10) / idcg) if idcg > 0 else 0.0
            cov = 1.0 if sum(rel_binary) > 0 else 0.0

            all_p5_rel.append(p5)
            all_p5_strict.append(p5_strict)
            all_r10.append(r10)
            all_mrr.append(mrr)
            all_ndcg.append(ndcg)
            all_cov.append(cov)
            all_uncertain.append(uncertain_cnt)

            b = cat_buckets.setdefault(qcat, {"p5": [], "p5_strict": [], "r10": [], "mrr": [], "ndcg": [], "cov": []})
            b["p5"].append(p5)
            b["p5_strict"].append(p5_strict)
            b["r10"].append(r10)
            b["mrr"].append(mrr)
            b["ndcg"].append(ndcg)
            b["cov"].append(cov)

            per_q.append({
                "query_id": qid,
                "category": qcat,
                "p_at_5": round(p5, 4),
                "p_at_5_strict": round(p5_strict, 4),
                "recall_at_10": round(r10, 4),
                "mrr_at_10": round(mrr, 4),
                "ndcg_at_10": round(ndcg, 4),
                "uncertain_in_top10": uncertain_cnt,
                "latency_ms": resp["latency_ms"],
            })

        by_cat = {
            c: {
                "num_queries": len(vals["p5"]),
                "precision_at_5": round(sum(vals["p5"]) / len(vals["p5"]), 4),
                "precision_at_5_strict": round(sum(vals["p5_strict"]) / len(vals["p5_strict"]), 4),
                "recall_at_10": round(sum(vals["r10"]) / len(vals["r10"]), 4),
                "mrr_at_10": round(sum(vals["mrr"]) / len(vals["mrr"]), 4),
                "ndcg_at_10": round(sum(vals["ndcg"]) / len(vals["ndcg"]), 4),
                "coverage_at_10": round(sum(vals["cov"]) / len(vals["cov"]), 4),
            }
            for c, vals in cat_buckets.items()
        }

        mode_reports[mode] = {
            "precision_at_5": round(sum(all_p5_rel) / len(all_p5_rel), 4),
            "precision_at_5_strict": round(sum(all_p5_strict) / len(all_p5_strict), 4),
            "recall_at_10": round(sum(all_r10) / len(all_r10), 4),
            "mrr_at_10": round(sum(all_mrr) / len(all_mrr), 4),
            "ndcg_at_10": round(sum(all_ndcg) / len(all_ndcg), 4),
            "relevant_result_coverage": round(sum(all_cov) / len(all_cov), 4),
            "total_uncertain_hits_in_top10": sum(all_uncertain),
            "mean_latency_ms": round(sum(all_lat) / len(all_lat), 2),
            "by_category": by_cat,
            "per_query": per_q,
        }
        print(
            f"[V2 Eval] {mode:13s} | P@5={mode_reports[mode]['precision_at_5']:.4f} "
            f"(strict={mode_reports[mode]['precision_at_5_strict']:.4f}) | "
            f"R@10={mode_reports[mode]['recall_at_10']:.4f} | "
            f"MRR={mode_reports[mode]['mrr_at_10']:.4f} | "
            f"nDCG@10={mode_reports[mode]['ndcg_at_10']:.4f} | "
            f"Cov={mode_reports[mode]['relevant_result_coverage']:.4f} | "
            f"Uncertain={sum(all_uncertain)} | Latency={mode_reports[mode]['mean_latency_ms']:.1f}ms",
            flush=True,
        )

    # Also evaluate compact quantized single-matrix BM25 + Provision (float16, dropping TF-IDF & LSA duplicates)
    import joblib
    from scipy import sparse
    from .cleaning import parse_query

    f16_path = out_dir / BM25_F16_MATRIX_PATH.name
    bm25_src_path = f16_path if f16_path.exists() else (out_dir / BM25_MATRIX_PATH.name)
    bm25_f16 = sparse.load_npz(bm25_src_path).tocsr()
    if bm25_f16.data.dtype != np.float16:
        bm25_f16.data = bm25_f16.data.astype(np.float16)
    tfidf_vec = joblib.load(out_dir / TFIDF_VECTORIZER_PATH.name)
    prov_vec = joblib.load(out_dir / PROV_VECTORIZER_PATH.name)
    prov_mat = sparse.load_npz(out_dir / PROV_MATRIX_PATH.name).tocsr()
    raw_csr_ram_mib = round(
        (bm25_f16.indices.nbytes + bm25_f16.indptr.nbytes + bm25_f16.data.nbytes) / (1024 * 1024),
        2,
    )

    f16_p5, f16_p5_s, f16_r10, f16_mrr, f16_ndcg, f16_lat = [], [], [], [], [], []
    for q in CURATED_JUDGMENTS:
        grades_map = {int(k): int(v[0]) for k, v in q["grades"].items()}
        pos_pool = {did for did, g in grades_map.items() if g >= 1}
        t0 = time.perf_counter()
        parsed = parse_query(q["query"])
        q_tf = tfidf_vec.transform([parsed.normalized_query])
        q_bin = (q_tf > 0).astype(np.float32)
        bm_scores = (bm25_f16 @ q_bin.T).toarray().ravel().astype(np.float32)
        hi = float(np.max(bm_scores)) if bm_scores.size else 1.0
        bm_cal = np.clip(bm_scores / max(hi, 1e-6), 0.0, 1.0)
        q_provs = parsed.provisions["canonical_tokens"]
        if q_provs:
            pr_hits = (prov_mat @ prov_vec.transform([" ".join(q_provs)]).T).toarray().ravel()
            pr_cal = np.clip(pr_hits / len(q_provs), 0.0, 1.0)
            comb = 0.70 * bm_cal + 0.30 * pr_cal
        else:
            comb = bm_cal
        top_ids = np.argsort(-comb)[:10].tolist()
        f16_lat.append((time.perf_counter() - t0) * 1000.0)
        raw_g = [grades_map.get(did, 0) for did in top_ids]
        rel_b = [1 if g >= 1 else 0 for g in raw_g]
        str_b = [1 if g == 2 else 0 for g in raw_g]
        gain_g = [max(0, g) for g in raw_g]
        ideal_g = sorted([max(0, g) for g in grades_map.values() if g > 0], reverse=True)
        idcg = dcg_at_k(ideal_g, 10)
        f16_p5.append(sum(rel_b[:5]) / 5.0)
        f16_p5_s.append(sum(str_b[:5]) / 5.0)
        f16_r10.append(sum(rel_b) / max(1, len(pos_pool)))
        fh = next((i + 1 for i, b in enumerate(rel_b) if b == 1), None)
        f16_mrr.append((1.0 / fh) if fh else 0.0)
        f16_ndcg.append((dcg_at_k(gain_g, 10) / idcg) if idcg > 0 else 0.0)

    compact_report = {
        "precision_at_5": round(sum(f16_p5) / len(f16_p5), 4),
        "precision_at_5_strict": round(sum(f16_p5_s) / len(f16_p5_s), 4),
        "recall_at_10": round(sum(f16_r10) / len(f16_r10), 4),
        "mrr_at_10": round(sum(f16_mrr) / len(f16_mrr), 4),
        "ndcg_at_10": round(sum(f16_ndcg) / len(f16_ndcg), 4),
        "mean_score_latency_ms_no_sqlite": round(sum(f16_lat) / len(f16_lat), 2),
        "raw_csr_ram_mib": raw_csr_ram_mib,
    }
    print(
        f"[Compact Float16 BM25+Prov] P@5={compact_report['precision_at_5']:.4f} "
        f"(strict={compact_report['precision_at_5_strict']:.4f}) | "
        f"R@10={compact_report['recall_at_10']:.4f} | MRR={compact_report['mrr_at_10']:.4f} | "
        f"nDCG@10={compact_report['ndcg_at_10']:.4f} | CSR_RAM={compact_report['raw_csr_ram_mib']} MiB",
        flush=True,
    )

    out_payload = {
        "num_queries": len(CURATED_JUDGMENTS),
        "total_judged_pairs": sum(len(q["grades"]) for q in CURATED_JUDGMENTS),
        "total_uncertain_labels": sum(1 for q in CURATED_JUDGMENTS for v in q["grades"].values() if v[0] == -1),
        "mode_comparison": mode_reports,
        "compact_float16_bm25_prov_ablation": compact_report,
    }
    (out_dir / EVAL_V2_REPORT_PATH.name).write_text(json.dumps(out_payload, indent=2), encoding="utf-8")
    return out_payload


if __name__ == "__main__":
    evaluate_v2()

