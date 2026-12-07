"use client";
import {
  Navbar,
  NavBody,
  NavItems,
  MobileNav,
  NavbarLogo,
  MobileNavHeader,
  MobileNavToggle,
  MobileNavMenu,
} from "@/components/ui/resizable-navbar";
import { useState, useEffect } from "react";
import { cn, scrollToSection } from "@/lib/utils";

const NavBar = () => {
  const navItems = [
    {
      name: "Home",
      link: "#home",
    },
    {
      name: "About",
      link: "#about",
    },
    {
      name: "Projects",
      link: "#projects",
    },
    {
      name: "Contact",
      link: "#contact",
    },
    { name: "Journal", link: "/journal" },
  ];

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("home");

  useEffect(() => {
    const handleScroll = () => {
      const sections = navItems.filter(item => item.link.startsWith("#")).map(item => item.link.substring(1));
      const scrollPosition = window.scrollY + 200; // Offset for better detection

      for (const section of sections) {
        const element = document.getElementById(section);
        if (element) {
          const { offsetTop, offsetHeight } = element;
          if (scrollPosition >= offsetTop && scrollPosition < offsetTop + offsetHeight) {
            setActiveSection(section);
            break;
          }
        }
      }
    };

    window.addEventListener("scroll", handleScroll);
    handleScroll(); // Initial check

    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    
      <Navbar>
        {/* Desktop Navigation */}
        <NavBody>
          <NavbarLogo />
          <NavItems items={navItems} activeSection={activeSection} />
        </NavBody>

        {/* Mobile Navigation */}
        <MobileNav>
          <MobileNavHeader>
            <NavbarLogo />
            <MobileNavToggle
              isOpen={isMobileMenuOpen}
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            />
          </MobileNavHeader>

          <MobileNavMenu
            isOpen={isMobileMenuOpen}
            onClose={() => setIsMobileMenuOpen(false)}
          >
            {navItems.map((item, idx) => {
              if (!item.link.startsWith("#")) {
                return <a key={item.link} href={item.link} className="text-neutral-300"
                  onClick={() => setIsMobileMenuOpen(false)}>{item.name}</a>;
              }
              const sectionId = item.link.substring(1);
              const isActive = activeSection === sectionId;
              return (
              <button
                key={`mobile-link-${idx}`}
                onClick={() => {setIsMobileMenuOpen(false); scrollToSection(item.name.toLowerCase())}}
                className={cn(
                  "relative block",
                  isActive ? "text-purple-500" : "text-neutral-300"
                )}
              >
                <span className="block">{item.name}</span>
              </button>
              );
            })}
            
          </MobileNavMenu>
        </MobileNav>
      </Navbar>
      
  
  );
}

export default NavBar;
