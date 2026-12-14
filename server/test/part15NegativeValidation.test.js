import test from "node:test";
import assert from "node:assert/strict";
import { validateTimetable } from "../src/services/timetableValidator.js";
import { buildTimetableValidationPrompt, timetableAiValidationSchema, validateGeminiTimetableReport } from "../src/services/timetableAiValidation.js";
import { requestGemini, parseGeminiJson } from "../src/services/geminiClient.js";
import AcademicYear from "../src/models/AcademicYear.js";
import Class from "../src/models/Class.js";
import Teacher from "../src/models/Teacher.js";
import Subject from "../src/models/Subject.js";
import Room from "../src/models/Room.js";
import Timetable from "../src/models/Timetable.js";
import { requireAcademicYear } from "../src/middleware/academicYear.js";
import { academicYearScope } from "../src/services/academicYearScope.js";

const config = { workingDays:["Monday"], periodsPerDay:4, periodDurationMinutes:55, startTime:"09:00", periodTimes:[{startTime:"09:00",endTime:"09:55"},{startTime:"09:55",endTime:"10:50"},{startTime:"11:05",endTime:"12:00"},{startTime:"12:00",endTime:"12:55"}] };
function fixture() {
  const classes=[{_id:"c1",className:"CSE",department:"CSE",semester:3,section:"A",batches:[{name:"A1"},{name:"A2"}]}];
  const subjects=[{_id:"s1",subjectCode:"CS1",subjectName:"Algorithms",section:"A",department:"CSE",semester:3,weeklyLectures:1,requiresLab:false,assignedTeachers:["t1"]},{_id:"s2",subjectCode:"CS2",subjectName:"Networks",section:"A",department:"CSE",semester:3,weeklyLectures:1,requiresLab:false,assignedTeachers:["t2"]},{_id:"sl",subjectCode:"CSL",subjectName:"Algorithms Lab",section:"A",department:"CSE",semester:3,weeklyLectures:0,requiresLab:true,labSessionsPerWeek:1,assignedTeachers:["t1"]}];
  const teachers=[{_id:"t1",name:"Ada",subjects:["CS1","CSL"],availableDays:["Monday"],maxWeeklyHours:4},{_id:"t2",name:"Grace",subjects:["CS2"],availableDays:["Monday"],maxWeeklyHours:4}];
  const rooms=[{_id:"r1",roomNumber:"R1",roomType:"Classroom"},{_id:"lab",roomNumber:"LAB1",roomType:"Laboratory"},{_id:"lab2",roomNumber:"LAB2",roomType:"Laboratory"}];
  const entries=[{class:"c1",subject:"s1",teacher:"t1",room:"r1",day:"Monday",startPeriod:1,periodLength:1,startTime:"09:00",endTime:"09:55",sessionType:"Lecture"}];
  return {classes,subjects,teachers,rooms,entries};
}
const task=(f,subject="s1",type="Lecture",batch)=>({classDoc:f.classes[0],subject:f.subjects.find(x=>x._id===subject),sessionType:type,...(batch?{batch:{name:batch}}:{})});
const codes=(result)=>result.errors.map(x=>x.code);
const finding=(entity,day,time,explanation,severity="error")=>({entity,day,time,explanation,severity});
const blank=()=>({status:"VALID",summary:"Checked fixture",scheduledSessionCount:0,checksCompleted:["teacher","room","class","workload","subject","lab","time","availability","room type"],passedChecks:[],errors:[],warnings:[],observations:[],unverifiedChecks:[],teacherConflicts:[],roomConflicts:[],classConflicts:[],subjectIssues:[],labIssues:[],workloadIssues:[],timingIssues:[],missingAssignments:[],recommendations:[]});

const scenarios=[
  ["teacher double-booking","TEACHER_CONFLICT",f=>{f.classes.push({...f.classes[0],_id:"c2",section:"B"});f.subjects.push({...f.subjects[0],_id:"s2",subjectCode:"CS2",assignedTeachers:["t1"]});f.rooms.push({_id:"r2",roomNumber:"R2",roomType:"Classroom"});f.entries.push({...f.entries[0],class:"c2",subject:"s2",room:"r2"});}],
  ["room double-booking","ROOM_CONFLICT",f=>{f.classes.push({...f.classes[0],_id:"c2",section:"B"});f.teachers.push({...f.teachers[1],_id:"t3",name:"Lin"});f.subjects.push({...f.subjects[1],_id:"s3",subjectCode:"CS3",assignedTeachers:["t3"]});f.entries.push({...f.entries[0],class:"c2",subject:"s3",teacher:"t3"});}],
  ["class overlap","CLASS_CONFLICT",f=>{f.subjects.push({...f.subjects[1],_id:"s3",subjectCode:"CS3",assignedTeachers:["t2"]});f.rooms.push({_id:"r2",roomNumber:"R2",roomType:"Classroom"});f.entries.push({...f.entries[0],subject:"s3",teacher:"t2",room:"r2"});}],
  ["weekly workload exceeded","WORKLOAD_EXCEEDED",f=>{f.teachers[0].maxWeeklyHours=0.5;}],
  ["missing lecture","MISSING_REQUIRED_SESSIONS",f=>{f.entries=[];}],
  ["missing laboratory","MISSING_REQUIRED_SESSIONS",f=>{f.entries=[];}],
  ["lab crosses break","NONCONTIGUOUS_LAB_PERIODS",f=>{f.rooms[0]=f.rooms[1];f.entries[0]={...f.entries[0],subject:"sl",room:"lab",sessionType:"Laboratory",startPeriod:2,periodLength:2,startTime:"09:55",endTime:"12:00"};}],
  ["teacher unavailable","TEACHER_UNAVAILABLE",f=>{f.teachers[0].availableDays=["Tuesday"];}],
  ["invalid room type","INVALID_LAB_ASSIGNMENT",f=>{f.entries[0].sessionType="Laboratory";f.entries[0].periodLength=2;f.entries[0].endTime="10:50";}],
];

for (const [name, expected, mutate] of scenarios) test(`isolated deterministic negative scenario: ${name}`,()=>{
  const f=fixture(); mutate(f); const expectedTasks=name==="missing lecture"?[task(f)]:name==="missing laboratory"?[task(f,"sl","Laboratory")]:[];
  const result=validateTimetable({...f,config,expectedTasks}); assert.ok(codes(result).includes(expected),`${name}: ${codes(result).join(",")}`);
  const unrelated=new Set(["TEACHER_CONFLICT","ROOM_CONFLICT","CLASS_CONFLICT","WORKLOAD_EXCEEDED","MISSING_REQUIRED_SESSIONS","NONCONTIGUOUS_LAB_PERIODS","TEACHER_UNAVAILABLE","INVALID_ROOM_TYPE"]); unrelated.delete(expected);
  assert.ok(!codes(result).some(code=>unrelated.has(code)),`${name} reported unrelated ${codes(result)}`);
});

test("Gemini mocked independent analysis sends actual fixture constraints and no deterministic findings",async()=>{
  const f=fixture(); f.entries.push({...f.entries[0],teacher:"t2",room:"lab",subject:"s2",class:"c1"});
  const context={academicYear:{id:"year-a"},timetable:{entries:f.entries},subjects:f.subjects,teachers:f.teachers,rooms:f.rooms,configuration:config,explicitConstraints:["No simultaneous teacher assignments"]};
  const prompt=buildTimetableValidationPrompt(context); assert.match(prompt,/Ada/); assert.match(prompt,/No simultaneous teacher assignments/); assert.doesNotMatch(prompt,/deterministicFindings|TEACHER_CONFLICT/);
  const ai=blank(); ai.status="INVALID"; ai.teacherConflicts=[finding("Ada","Monday","09:00-09:55","Ada has simultaneous assignments in CSE-A and CSE-A.")];
  const text=JSON.stringify(ai); const response=await requestGemini(prompt,{apiKey:"mock",responseSchema:{type:"OBJECT"},fetchImpl:async(_url,options)=>{const body=JSON.parse(options.body);assert.match(body.contents[0].parts[0].text,/saved timetable/);assert.equal(body.generationConfig.responseMimeType,"application/json");return{ok:true,json:async()=>({candidates:[{content:{parts:[{text}]}}]})};}});
  const normalized=validateGeminiTimetableReport(parseGeminiJson(response),f.entries.length);assert.equal(normalized.status,"INVALID");assert.equal(normalized.teacherConflicts.length,1);
});

test("Gemini independently receives all nine isolated violation fixtures through mocked provider requests",async()=>{
  const fields=["teacherConflicts","roomConflicts","classConflicts","workloadIssues","subjectIssues","subjectIssues","timingIssues","teacherConflicts","labIssues"];
  for(const [index,[name,,mutate]] of scenarios.entries()){
    const f=fixture();mutate(f);
    const context={academicYear:{id:"fixture-year"},scope:{classes:f.classes},timetable:{entries:f.entries},subjects:f.subjects,teachers:f.teachers,rooms:f.rooms,configuration:config,explicitConstraints:["Teacher, room, and class overlaps are prohibited.","Labs require consecutive periods in laboratory rooms."]};
    const prompt=buildTimetableValidationPrompt(context);const value=blank();value.status="INVALID";value[fields[index]]=[finding("Fixture entity", "Monday", "09:00-09:55",`${name} detected from the supplied fixture.`)];
    const raw=await requestGemini(prompt,{apiKey:"mock",responseSchema:timetableAiValidationSchema,fetchImpl:async(_url,options)=>{const submitted=JSON.parse(options.body).contents[0].parts[0].text;assert.equal(submitted,prompt);assert.ok(submitted.includes(JSON.stringify(context)),`${name}: fixture context omitted`);assert.doesNotMatch(submitted,/deterministicFindings|TEACHER_CONFLICT|ROOM_CONFLICT|WORKLOAD_EXCEEDED/);return{ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify(value)}]}}]})};}});
    const normalized=validateGeminiTimetableReport(parseGeminiJson(raw),f.entries.length);assert.equal(normalized.status,"INVALID",name);assert.ok(normalized.errors.some((item)=>item.explanation.includes(name)),name);
  }
});

test("Gemini malformed and incomplete results never normalize to VALID",()=>{assert.throws(()=>parseGeminiJson("not-json"));assert.throws(()=>validateGeminiTimetableReport({status:"VALID",summary:"missing fields"},1));const value=blank();value.status="INCOMPLETE";assert.equal(validateGeminiTimetableReport(value,1).status,"INCOMPLETE");});

test("Gemini failure has no fabricated successful validation result",async()=>{await assert.rejects(requestGemini("fixture",{apiKey:"mock",fetchImpl:async()=>({ok:false,status:503,json:async()=>({error:{message:"temporary"}})})}),(e)=>e.status===503);});

test("batch overlaps preserve independent batches and catch same-batch and whole-section conflicts",()=>{
  const f=fixture();f.classes[0].batches=[{name:"A1"},{name:"A2"}];
  const lab1={...f.entries[0],room:"lab",subject:"sl",sessionType:"Laboratory",periodLength:2,endTime:"10:50",batch:"A1"};
  const lab2={...lab1,room:"lab2",teacher:"t2",batch:"A2"};
  assert.ok(!codes(validateTimetable({...f,entries:[lab1,lab2],config})).includes("CLASS_CONFLICT"));
  assert.ok(codes(validateTimetable({...f,entries:[lab1,{...lab1,room:"lab2",teacher:"t2"}],config})).includes("CLASS_CONFLICT"));
  assert.ok(codes(validateTimetable({...f,entries:[lab1,{...f.entries[0],room:"r1"}],config})).includes("CLASS_CONFLICT"));
  const roomConflict=validateTimetable({...f,entries:[lab1,{...lab2,room:"lab"}],config});assert.ok(codes(roomConflict).includes("ROOM_CONFLICT"));
  const teacherConflict=validateTimetable({...f,entries:[lab1,{...lab2,teacher:"t1"}],config});assert.ok(codes(teacherConflict).includes("TEACHER_CONFLICT"));
});

test("selected-year middleware and real validation query scopes isolate two academic years",async()=>{
  const original=AcademicYear.findById;
  const years=[new AcademicYear({_id:"650000000000000000000001",year:"2026-2027",name:"Year A"}),new AcademicYear({_id:"650000000000000000000002",year:"2027-2028",name:"Year B"})];
  const schemas=[Timetable,Class,Teacher,Subject,Room];
  assert.equal(AcademicYear.schema.path("year").options.unique,true);
  for(const model of schemas)assert.equal(model.schema.path("academicYearId").options.ref,"AcademicYear");
  try {
    AcademicYear.findById=async(id)=>years.find((year)=>String(year._id)===String(id))||null;
    const records=schemas.flatMap((model,index)=>[{model,academicYearId:years[0]._id,label:`A-${index}`},{model,academicYearId:years[1]._id,label:`B-${index}`}]);
    for(const year of years){
      let passed=false;
      const req={get:()=>String(year._id),body:{},query:{}};
      const res={status(code){this.code=code;return this;},json(value){this.value=value;return this;}};
      await requireAcademicYear()(req,res,()=>{passed=true;});
      assert.equal(passed,true);assert.equal(String(req.academicYearId),String(year._id));
      for(const model of schemas){
        const query=academicYearScope(req.academicYearId,{_id:{$in:["selected-record"]}});
        assert.equal(query.academicYearId,year._id);
        const selected=records.filter((record)=>record.model===model && String(record.academicYearId)===String(query.academicYearId));
        assert.equal(selected.length,1);assert.equal(selected[0].label,`${year===years[0]?"A":"B"}-${schemas.indexOf(model)}`);
      }
    }
  } finally { AcademicYear.findById=original; }
});
