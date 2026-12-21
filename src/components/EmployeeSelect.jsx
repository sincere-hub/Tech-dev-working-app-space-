import "./communication-repair.css";
import {positionLabel,accessLabel} from "./ProfileRequirements.jsx";

import {
  Children,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  useState
} from "react";

import { createPortal } from "react-dom";

import {
  Search,
  Check,
  ChevronDown,
  UserRound,
  X
} from "lucide-react";

import EmployeeAvatar, {
  useEmployeeDirectory
} from "./EmployeeAvatar.jsx";

export function employeeRoleLabel(role) {

  const roles = {

    admin:"Administrator",

    manager:"Manager",

    employee:"Employee"

  };

  return roles[role] || "";

}

// ========================================
// NOTIFICATION SENDER ROLE
// ========================================



export function NoticeSenderRole({notice}) {

  const directory = useEmployeeDirectory();

  const employee = directory?.get(
    notice.author_id
  );

  const role = employeeRoleLabel(
    notice.author?.role || employee?.role
  );

  // Display only the actual higher-level role.
  // Do not append Employee or generic job titles.

  if (!["Administrator","Manager"].includes(role)) {
    return null;
  }

  return (

    <span className="td-notice-sender-role">

      <span>{role}</span>

    </span>

  );

}

function optionText(children) {

  return Children.toArray(children)
    .map(child => {

      if (typeof child === "string") {

        return child;

      }

      if (typeof child === "number") {

        return String(child);

      }

      if (isValidElement(child)) {

        return optionText(
          child.props.children
        );

      }

      return "";

    })
    .join("")
    .trim();

}

export default function EmployeeSelect({

  children,

  value,

  defaultValue,

  onChange,

  onInvalid,

  disabled,

  required,

  name,

  id,

  ...nativeProps

}) {

  const directory =
    useEmployeeDirectory();

  const native = useRef(null);

  const trigger = useRef(null);

  const dialog = useRef(null);

  const searchInput = useRef(null);

  const panelId = useId();

  const controlled =
    value !== undefined;

  const [selected,setSelected] =
    useState(String(defaultValue ?? ""));

  const [opened,setOpened] =
    useState(false);

  const [query,setQuery] =
    useState("");

  const [validation,setValidation] =
    useState("");

  const [position,setPosition] =
    useState({});

  const choices = Children.toArray(children)

    .filter(child =>

      isValidElement(child) &&
      child.type === "option"

    )

    .map(child => {

      const label = optionText(
        child.props.children
      );

      const key = String(
        child.props.value ?? label
      );

      const employeeId = String(

        child.props["data-employee-id"] ??
        key

      );

      const person =
        directory?.get(employeeId);

      return {

        value:key,

        employeeId,

        label,

        disabled:
          Boolean(child.props.disabled),

        role:
          accessLabel(person),

        jobTitle:
          person?positionLabel(person):""

      };

    });

  const currentValue = controlled
    ?String(value ?? "")
    :selected;

  const current = choices.find(

    choice =>
      choice.value === currentValue

  );

  const label =

    nativeProps["aria-label"] ||

    ({
      assignee:"Assign employee",
      employee:"Select employee",
      owner_id:"Select owner",
      reviewer:"Select reviewer",
      maintainer_id:"Select maintainer"
    }[name]) ||

    "Select employee";

  const matches = choices.filter(choice =>

    [
      choice.label,
      choice.role,
      choice.jobTitle
    ]
      .join(" ")
      .toLowerCase()
      .includes(
        query.trim().toLowerCase()
      )

  );

  // Read the browser's actual selected value.
  // This also handles default selections.

  useLayoutEffect(()=>{

    if (
      !controlled &&
      native.current &&
      native.current.value !== selected
    ) {

      setSelected(
        native.current.value
      );

    }

  });

  // Keep the photo picker synchronised after
  // successful task, shift or payroll submission.

  useEffect(()=>{

    const form = native.current?.form;

    if (!form) return;

    function reset() {

      requestAnimationFrame(()=>{

        if (!controlled && native.current) {

          setSelected(
            native.current.value
          );

        }

        setValidation("");

      });

    }

    form.addEventListener("reset",reset);

    return ()=>{

      form.removeEventListener(
        "reset",
        reset
      );

    };

  },[controlled]);

  function closePicker() {

    setOpened(false);

    setQuery("");

    requestAnimationFrame(()=>{

      if (trigger.current?.isConnected) {

        trigger.current.focus();

      }

    });

  }

  function openPicker() {

    if (disabled || !trigger.current) return;

    const rect =
      trigger.current.getBoundingClientRect();

    const width = Math.min(

      Math.max(rect.width,300),

      window.innerWidth-24

    );

    const height = Math.min(

      420,

      window.innerHeight-24

    );

    const left = Math.max(

      12,

      Math.min(

        rect.left,

        window.innerWidth-width-12

      )

    );

    const top = Math.max(

      12,

      Math.min(

        rect.bottom+6,

        window.innerHeight-height-12

      )

    );

    setPosition({

      left: left+"px",

      top: top+"px",

      width: width+"px",

      maxHeight: height+"px"

    });

    setQuery("");

    setOpened(true);

  }

  useLayoutEffect(()=>{

    if (!opened || !dialog.current) return;

    const panel = dialog.current;

    if (!panel.open) {

      panel.showModal();

    }

    searchInput.current?.focus();

    return ()=>{

      if (panel.open) panel.close();

    };

  },[opened]);

  useEffect(()=>{

    if (disabled && opened) {

      setOpened(false);

    }

  },[disabled,opened]);

  // Retain the native change event so existing
  // application callbacks continue to work.

  function choose(choice) {

    if (
      disabled ||
      choice.disabled ||
      !native.current
    ) return;

    const select = native.current;

    closePicker();

    select.value = choice.value;

    if (!controlled) {

      setSelected(choice.value);

    }

    select.dispatchEvent(

      new Event("change",{

        bubbles:true

      })

    );

    setValidation("");

  }

  function handleNativeChange(event) {

    if (!controlled) {

      setSelected(event.target.value);

    }

    setValidation("");

    onChange?.(event);

  }

  function handleInvalid(event) {

    onInvalid?.(event);

    if (event.defaultPrevented) return;

    event.preventDefault();

    setValidation(

      native.current?.validationMessage ||
      "Please select an employee."

    );

    trigger.current?.focus();

  }

  function renderAvatar(choice) {

    if (!choice?.employeeId) {

      return (

        <span className="td-picker-placeholder">

          <UserRound size={19}/>

        </span>

      );

    }

    return (

      <EmployeeAvatar

        employeeId={choice.employeeId} eager

        name={choice.label}

        interactive={false}

      />

    );

  }

  function renderIdentity(choice) {

    return (

      <span className="td-picker-identity">

        <strong>

          {choice?.label || label}

        </strong>

        {(choice?.role || choice?.jobTitle)&&(

          <small>

            {[
              choice.role,
              choice.jobTitle
            ]
              .filter(Boolean)
              .filter(
                (item,index,array) =>
                  array.indexOf(item)===index
              )
              .join(" · ")}

          </small>

        )}

        {choice?.employeeId &&

          choices.filter(
            item =>
              item.label===choice.label
          ).length>1 && (

            <small>

              ID: {choice.employeeId.slice(0,8)}

            </small>

        )}

      </span>

    );

  }

  return (

    <span className="td-employee-picker">

      <button

        ref={trigger}

        id={id}

        type="button"

        className="td-picker-trigger"

        disabled={disabled}

        aria-haspopup="dialog"

        aria-expanded={opened}

        aria-controls={
          opened?panelId:undefined
        }

        aria-invalid={
          Boolean(validation)
        }

        aria-label={
          label+": "+(
            current?.label ||
            "No selection"
          )
        }

        onClick={openPicker}

      >

        {renderAvatar(current)}

        {renderIdentity(current)}

        <ChevronDown

          size={17}

          aria-hidden="true"

        />

      </button>

      {/* Original form control retained. */}

      <select

        {...nativeProps}

        ref={native}

        className="td-picker-native"

        name={name}

        disabled={disabled}

        required={required}

        value={value}

        defaultValue={defaultValue}

        tabIndex={-1}

        aria-hidden="true"

        onChange={handleNativeChange}

        onInvalid={handleInvalid}

      >

        {children}

      </select>

      {validation&&(

        <span

          className="td-picker-validation"

          role="alert"

        >

          {validation}

        </span>

      )}

      {opened&&createPortal(

        <dialog

          ref={dialog}

          id={panelId}

          className="td-employee-picker-panel"

          style={position}

          aria-label={label}

          onCancel={event=>{

            event.preventDefault();

            closePicker();

          }}

          onClick={event=>{

            if (
              event.target===event.currentTarget
            ) {

              closePicker();

            }

          }}

        >

          <div className="td-picker-panel-inner">

            <header>

              <strong>{label}</strong>

              <button

                type="button"

                aria-label="Close employee selection"

                onClick={closePicker}

              >

                <X size={19}/>

              </button>

            </header>

            <div className="td-picker-search">

              <Search size={18}/>

              <input

                ref={searchInput}

                type="search"

                aria-label="Search employees"

                placeholder="Name, role or job title"

                value={query}

                onChange={event=>

                  setQuery(event.target.value)

                }

              />

            </div>

            <div

              className="td-picker-results"

              role="group"

              aria-label="Available employees"

            >

              {matches.map((choice,index)=>(

                <button

                  key={choice.value+":"+index}

                  type="button"

                  className="td-picker-option"

                  disabled={choice.disabled}

                  aria-pressed={

                    choice.value===currentValue

                  }

                  onClick={()=>choose(choice)}

                >

                  {renderAvatar(choice)}

                  {renderIdentity(choice)}

                  {choice.value===currentValue&&(

                    <Check

                      size={18}

                      aria-hidden="true"

                    />

                  )}

                </button>

              ))}

              {!matches.length&&(

                <p role="status">

                  No matching employees found.

                </p>

              )}

            </div>

          </div>

        </dialog>,

        document.body

      )}

    </span>

  );

}

