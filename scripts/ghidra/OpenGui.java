package rea;

import java.util.List;
import javax.swing.SwingUtilities;

import ghidra.GhidraApplicationLayout;
import ghidra.GhidraLaunchable;
import ghidra.GhidraRun;
import ghidra.framework.main.AppInfo;
import ghidra.framework.model.DomainFile;
import ghidra.framework.model.Project;
import ghidra.framework.model.ToolManager;
import ghidra.framework.plugintool.PluginTool;

/**
 * Starts the normal Ghidra GUI on a project and opens one program of that project in the CodeBrowser,
 * so nobody has to find and double-click the exe (make ghidra-easy, ghidra-todo, ...).
 *
 * Started by scripts/ghidra.mjs through Ghidra's own launcher: args = <project.gpr> <program name in the project>
 */
public class OpenGui implements GhidraLaunchable {

	@Override
	public void launch(GhidraApplicationLayout layout, String[] args) throws Exception {
		String gpr = args[0];
		String program = args.length > 1 ? args[1] : null;

		new GhidraRun().launch(layout, new String[] { gpr }); // the usual startup: splash, front end, opens the project

		if (program == null) {
			return;
		}
		Thread waiter = new Thread(() -> {
			try {
				Project project = null;
				for (int i = 0; i < 300 && project == null; i++) { // up to 60 s
					project = AppInfo.getActiveProject();
					if (project == null) {
						Thread.sleep(200);
					}
				}
				if (project == null) {
					System.err.println("OpenGui: no active project, open the program by hand");
					return;
				}
				Thread.sleep(1500); // let the front end finish restoring its tools
				final Project p = project;
				SwingUtilities.invokeLater(() -> open(p, program));
			}
			catch (Exception e) {
				e.printStackTrace();
			}
		}, "OpenGui");
		waiter.setDaemon(true);
		waiter.start();
	}

	private static void open(Project project, String program) {
		DomainFile file = project.getProjectData().getRootFolder().getFile(program);
		if (file == null) {
			System.err.println("OpenGui: " + program + " is not in the project, open it by hand");
			return;
		}
		ToolManager tools = project.getToolManager();
		PluginTool[] running = tools.getRunningTools();
		if (running.length > 0) {
			running[0].acceptDomainFiles(new DomainFile[] { file }); // a tool restored from the last session
		}
		else {
			project.getToolServices().launchDefaultTool(List.of(file));
		}
	}
}
