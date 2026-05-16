import os
import uuid
from fastapi import FastAPI, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from PyPDF2 import PdfReader
import chromadb
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_groq import ChatGroq
from langchain_core.prompts import PromptTemplate
from dotenv import load_dotenv

load_dotenv()
app = FastAPI()

# Enable cross-origin requests for the Node Manager
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize AI Model (Groq Llama 3.3)
llm = ChatGroq(
    temperature=0, 
    model_name="llama-3.3-70b-versatile", 
    groq_api_key=os.getenv("GROQ_API_KEY")
)

# Initialize Vector Database (ChromaDB)
client = chromadb.PersistentClient(path="./chroma_db")
collection = client.get_or_create_collection("career_knowledge_base")

def extract_text(filepath):
    """Extracts text from uploaded PDF files."""
    try:
        reader = PdfReader(filepath)
        return "\n".join([p.extract_text() for p in reader.pages if p.extract_text()])
    except Exception as e:
        print(f"Extraction Error: {e}")
        return ""

@app.post("/ingest")
async def ingest(file: UploadFile = File(...), doc_type: str = Form(...)):
    """Ingests PDF content into the Vector Store."""
    try:
        content = await file.read()
        temp_path = f"temp_{uuid.uuid4().hex}_{file.filename}"
        with open(temp_path, "wb") as f:
            f.write(content)
        
        text = extract_text(temp_path)
        if not text:
            return {"status": "error", "message": "Failed to extract text"}

        # Splitting text for RAG
        chunks = RecursiveCharacterTextSplitter(
            chunk_size=600, 
            chunk_overlap=120
        ).split_text(text)
        
        # Clear old version of this specific document type
        collection.delete(where={"type": doc_type}) 
        
        collection.add(
            documents=chunks, 
            metadatas=[{"type": doc_type}] * len(chunks),
            ids=[f"{doc_type}_{uuid.uuid4().hex}" for _ in chunks]
        )
        
        os.remove(temp_path)
        return {"status": "success"}
    except Exception as e:
        return {"status": "error", "message": str(e)}

@app.post("/analyze")
async def analyze(type: str = Form(...), target_role: str = Form(None)):
    """Performs Career Analysis using RAG context."""
    try:
        # Retrieve Resume Context (Primary Source)
        res_data = collection.query(query_texts=["resume"], where={"type": "resume"}, n_results=5)
        res_ctx = "\n".join(res_data['documents'][0]) if res_data['documents'] and res_data['documents'][0] else ""
        
        if not res_ctx:
            return {"result": "Resume context missing. Please sync resume."}

        # 1. SPECIALIZED SKILL GAP WITH NPTEL LINKS
        if type == "Skill Gap":
            prompt = PromptTemplate.from_template(
                "SYSTEM: You are an Academic Mentor for Indian Engineering students specializing in NPTEL/Swayam.\n"
                "CONTEXT: {r}\nTARGET ROLE: {role}\n"
                "TASK: \n"
                "1. Identify 3 critical technical skills the user is lagging in for this role.\n"
                "2. For each, recommend a specific NPTEL/Swayam course title.\n"
                "3. Provide a Swayam search link: https://swayam.gov.in/explorer?searchText=[CourseName].\n"
                "FORMAT: Use 'ITEM X.' for each point and **Bold** for course titles."
            )
            input_vars = {"r": res_ctx, "role": target_role or "Data Scientist"}

        # 2. ROADMAP WITH HIGHLIGHTS
        elif type == "Roadmap":
            prompt = PromptTemplate.from_template(
                "SYSTEM: You are a Career Coach.\n"
                "RESUME: {r}\nROLE: {role}\n"
                "TASK: 1. Extract 3 most important highlights from the resume.\n"
                "2. Provide a 6-month step-by-step roadmap to become a Senior {role}.\n"
                "FORMAT: Use 'ITEM X.' for steps."
            )
            input_vars = {"r": res_ctx, "role": target_role or "Data Scientist"}

        # 3. JD MATCH (Comparing Resume to JD)
        elif type == "JD Match":
            jd_data = collection.query(query_texts=["job requirements"], where={"type": "jd"}, n_results=5)
            jd_ctx = "\n".join(jd_data['documents'][0]) if jd_data['documents'] and jd_data['documents'][0] else ""
            

            prompt = PromptTemplate.from_template( "Compare RESUME: {r} with JOB DESCRIPTION: {j}.\n" "Assess based on experience, qualifications, skills, and requirements.\n" "Return:\n" "Eligibility: Eligible / Partially Eligible / Not Eligible\n" "Match Score: XX%\n" "Strong Matches\n" "Missing Requirements (3 specific points)\n" "Final Verdict\n" "FORMAT: Use 'ITEM X.' for points." )
            input_vars = {"r": res_ctx, "j": jd_ctx}

        # 4. GENERAL ATS SCORE
        elif type == "ATS Score":
            prompt = PromptTemplate.from_template(
                "SYSTEM: You are a professional recruiter.\n"
                "IMPORTANT: Your response MUST start with the score: 'Score: XX%'.\n"
                "RESUME: {r}\nROLE: {role}\n"
                "TASK: Evaluate the resume compatibility for {role}. Provide score and 3 reasons."
            )
            input_vars = {"r": res_ctx, "role": target_role}

        else:
            prompt = PromptTemplate.from_template("Analyze context: {r} for Role: {role}.")
            input_vars = {"r": res_ctx, "role": target_role}

        # Execution
        chain = prompt | llm
        response = chain.invoke(input_vars)
        return {"result": response.content}

    except Exception as e:
        return {"result": f"Processing Error: {str(e)}"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)