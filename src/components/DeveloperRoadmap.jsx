import {Network,ArrowUpRight} from "lucide-react";

import WorkplaceIcon from "./WorkplaceIcon.jsx";

import {
    workplaceModules,
    canAccessWorkplaceModule
} from "../lib/workplaceModules.js";

const roadmap = [

    {
        id:"platform.internal-platform",
        title:"Internal developer platform",
        stage:"FOUNDATION",
        description:"Services & environments",
        accent:"#51dce8"
    },

    {
        id:"platform.code-review",
        title:"Code review & search",
        stage:"DEVELOPMENT",
        description:"Repositories & source code",
        accent:"#80b9ff"
    },

    {
        id:"platform.cicd",
        title:"CI/CD pipelines",
        stage:"INTEGRATION",
        description:"Automated delivery",
        accent:"#69a9f5"
    },

    {
        id:"platform.build-systems",
        title:"Build systems",
        stage:"COMPILATION",
        description:"Builds & artifacts",
        accent:"#a6a5ff"
    },

    {
        id:"platform.testing",
        title:"Automatic testing",
        stage:"QUALITY",
        description:"Security & application QA",
        accent:"#67e2bc"
    },

    {
        id:"platform.deployments",
        title:"Deployment & rollback",
        stage:"RELEASE",
        description:"Deployments & feature flags",
        accent:"#f2b978"
    },

    {
        id:"platform.operations",
        title:"Monitoring & on-call",
        stage:"OPERATIONS",
        description:"Health & incident management",
        accent:"#63ddd5"
    }

];

export default function DeveloperRoadmap({
    role="employee",
    onNavigate
}) {

    const modules = roadmap.filter(item=>

        workplaceModules.some(
            module=>module.id===item.id
        ) &&

        canAccessWorkplaceModule(
            item.id,
            role
        )
    );

    if (!modules.length) return null;

    const complete = modules.length===7;

    return (

        

        <section
            className="td-developer-roadmap"

            

            

            
    

            data-complete={complete}

            aria-label="Developer productivity and infrastructure"

        >

            <div
                className="td-roadmap-ambient"
                aria-hidden="true"
            />

            <header className="td-roadmap-header">

                <div className="td-roadmap-brand">

                    <Network size={27}/>

                </div>

                <div className="td-roadmap-heading">

                    <span className="td-roadmap-kicker">

                        ENGINEERING WORKSPACE

                    </span>

                    <h2>Developer Infrastructure</h2>

                    <p>

                        Development, delivery and operations

                    </p>

                </div>

                <div className="td-roadmap-count">

                    <strong>

                        {String(modules.length).padStart(2,"0")}

                    </strong>

                    <small>MODULES</small>

                </div>

            </header>

            <div className="td-roadmap-network">

                {complete && (

                    <svg

                        className="td-roadmap-connections"

                        viewBox="0 0 800 320"

                        preserveAspectRatio="none"

                        aria-hidden="true"

                    >

                        <path

                            className="td-roadmap-track"

                            d="M100 80 H700 V240 H300"

                        />

                        <path

                            className="td-roadmap-flow"

                            d="M100 80 H700 V240 H300"

                        />

                    </svg>

                )}

                {modules.map((module,index)=>(

                    <button

                        type="button"

                        key={module.id}

                        className="td-roadmap-node"

                        style={{

                            "--node-accent":module.accent,

                            "--node-index":index

                        }}

                        onClick={()=>
                            onNavigate("suite",module.id)
                        }

                        aria-label={"Open "+module.title}

                    >

                        <div className="td-roadmap-node-top">

                            <div className="td-roadmap-node-icon">

                                <WorkplaceIcon

                                    id={module.id}

                                    size={24}

                                />

                            </div>

                            <span className="td-roadmap-number">

                                {String(
                                    index+1
                                ).padStart(2,"0")}

                            </span>

                        </div>

                        <small className="td-roadmap-stage">

                            {module.stage}

                        </small>

                        <strong>{module.title}</strong>

                        <div className="td-roadmap-node-bottom">

                            <span>{module.description}</span>

                            <ArrowUpRight size={16}/>

                        </div>

                    </button>

                ))}

            </div>

            <footer className="td-roadmap-footer">

                <span className="td-roadmap-dot"/>

                <span>

                    Your engineering tools, connected in one workspace.

                </span>

                <small>Select a module to explore</small>

            </footer>

        </section>
    );
}
